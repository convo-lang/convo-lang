import { convoGitService, ConvoImport, convoImportModifiers, ConvoImportService, ConvoModule, createConvoDataUrl, getConvoImportDataUrlContentType, getConvoImportFilters, getConvoImportListHeadChars, getConvoImportLsModifier, getConvoImportTreeModifier, isConvoImportPathIncluded } from "@convo-lang/convo-lang";
import { escapeRegex, getUriProtocol, Lock } from "@iyio/common";
import { pathExistsAsync } from "@iyio/node-common";
import { Dirent } from "node:fs";
import { open, readdir, readFile, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/**
 * Directories skipped when matching globs
 */
const ignoredDirs=new Set(['node_modules','.git','venv']);

/**
 * Directories skipped when matching globs using the `!includeIgnored` modifier
 */
const alwaysIgnoredDirs=new Set(['.git']);

/**
 * Max number of concurrent file system operations
 */
const maxConcurrentFsOps=10;

const fsLock=new Lock(maxConcurrentFsOps);

/**
 * Runs a file system operation once a concurrency slot is available. Do not call limitFsAsync
 * recursively from within the callback or slots can deadlock.
 */
const limitFsAsync=async <T>(fn:()=>Promise<T>):Promise<T>=>{
    const release=await fsLock.waitAsync();
    try{
        return await fn();
    }finally{
        release();
    }
}

/**
 * Options used when an import only lists files using the `!ls` or `!tree` modifiers
 */
interface ListModeOptions
{
    /**
     * Number of bytes to read from the start of each file. Undefined when no head is needed.
     */
    headBytes?:number;
}

/**
 * Imports files from the local file system. Glob paths are supported where `*` matches within a
 * directory and `**` matches any depth. Git ignored files are excluded from glob imports unless
 * the `!includeIgnored` modifier is used. When the `!ls` or `!tree` modifiers are used only the
 * size of files and the bytes needed for the head column are read. File system operations are
 * limited to 10 concurrent operations.
 */
export class ConvoFsImportService implements ConvoImportService
{
    public canImport(path:string):boolean
    {
        const proto=getUriProtocol(path);
        return !proto || proto==='file';
    }

    public async handleImport(_import:ConvoImport):Promise<ConvoModule|ConvoModule[]|null>
    {
        const path=_import.targetPath??_import.name;
        const listMode=getListModeOptions(_import);
        const load=(filePath:string,name:string)=>(listMode?
            loadListModuleAsync(filePath,name,_import.sourceDirectory,listMode,_import.modifiers)
        :
            loadModuleAsync(filePath,name,_import.sourceDirectory,_import.modifiers)
        );

        const filters=getConvoImportFilters(_import.modifiers);

        if(!path.includes('*')){
            return isConvoImportPathIncluded(path,filters)?await load(path,_import.name):null;
        }

        const includeIgnored=_import.modifiers.includes(convoImportModifiers.includeIgnored);
        let files=(await matchGlobAsync(path,includeIgnored?alwaysIgnoredDirs:ignoredDirs)).filter(f=>isConvoImportPathIncluded(f,filters));
        if(!includeIgnored){
            files=await removeGitIgnoredAsync(files);
        }
        return await Promise.all(files.map(f=>load(f,f)));
    }
}

/**
 * Returns list mode options if the import uses the `!ls` or `!tree` modifiers
 */
const getListModeOptions=(_import:ConvoImport):ListModeOptions|undefined=>{
    const ls=getConvoImportLsModifier(_import);
    const tree=getConvoImportTreeModifier(_import);
    if(!ls && !tree){
        return undefined;
    }
    const heads=[getConvoImportListHeadChars(ls),getConvoImportListHeadChars(tree)].filter(h=>h) as number[];
    return {headBytes:heads.length?Math.max(...heads):undefined};
}

const getRelativeName=(filePath:string,sourceDirectory:string|undefined):string=>(
    relative(resolve(sourceDirectory??'.'),resolve(filePath)).split(sep).join('/')
);

/**
 * Loads a module. Binary files are loaded as data urls unless the `!raw` modifier is used.
 */
const loadModuleAsync=async (filePath:string,name:string,sourceDirectory:string|undefined,modifiers:string[]):Promise<ConvoModule>=>{
    const contentType=getConvoImportDataUrlContentType(filePath,modifiers);
    if(contentType){
        const data=await limitFsAsync(()=>readFile(filePath));
        return {
            name,
            content:createConvoDataUrl(contentType,data),
            isDataUrl:true,
            size:data.length,
            filePath,
            relativeName:getRelativeName(filePath,sourceDirectory),
        };
    }
    const isConvo=filePath.toLowerCase().endsWith('.convo');
    const file=await limitFsAsync(()=>readFile(filePath,'utf8'));
    return {
        name,
        convo:isConvo?file:undefined,
        content:isConvo?undefined:file,
        filePath,
        relativeName:getRelativeName(filePath,sourceDirectory),
    };
}

/**
 * Loads a module for file listing. The size is read using stat and only the head bytes of the
 * file are read. All files, including convo files, are treated as content. The head of binary
 * files is not read unless the `!raw` modifier is used.
 */
const loadListModuleAsync=async (filePath:string,name:string,sourceDirectory:string|undefined,options:ListModeOptions,modifiers:string[]):Promise<ConvoModule>=>{
    const headBytes=getConvoImportDataUrlContentType(filePath,modifiers)?undefined:options.headBytes;
    const {size,content}=await limitFsAsync(async ()=>{
        const {size}=await stat(filePath);
        return {
            size,
            content:headBytes?await readHeadAsync(filePath,Math.min(size,headBytes)):'',
        };
    });
    return {
        name,
        content,
        size,
        filePath,
        relativeName:getRelativeName(filePath,sourceDirectory),
    };
}

/**
 * Reads the given number of bytes from the start of a file
 */
const readHeadAsync=async (filePath:string,bytes:number):Promise<string>=>{
    if(bytes<=0){
        return '';
    }
    const handle=await open(filePath,'r');
    try{
        const buffer=Buffer.alloc(bytes);
        const {bytesRead}=await handle.read(buffer,0,bytes,0);
        return buffer.subarray(0,bytesRead).toString('utf8');
    }finally{
        await handle.close();
    }
}

let gitRoot:{cwd:string,path:string}|undefined;
const getGitRootAsync=async ()=>{
    let current=resolve('.');
    const cwd=process.cwd();
    if(gitRoot && gitRoot.cwd===cwd){
        return gitRoot;
    }
    while(true){
        const gitPath=resolve(current,'.git');
        if(await pathExistsAsync(gitPath)){
            return gitRoot={path:current,cwd}
        }

        const parent=dirname(current);
        if(parent===current){
            return undefined;
        }

        current=parent;
    }
}

/**
 * Removes git ignored files using the `convoGitService`. All files are returned if no git service
 * is registered or the git check fails.
 */
const removeGitIgnoredAsync=async (files:string[]):Promise<string[]>=>{
    const git=convoGitService.get();
    if(!git || !files.length){
        return files;
    }
    try{
        const r=await git.gitStatusAsync({paths:files});
        if(!r.success){
            return files;
        }
        const gitRoot=(await getGitRootAsync())?.path??process.cwd();
        const ignored=r.result.filter(s=>s.isIgnored).map(s=>isAbsolute(s.path)?s:join(gitRoot,s.path));

        return ignored.length?files.filter(f=>!ignored.includes(f)):files;
    }catch{
        return files;
    }
}

/**
 * Returns the sorted paths of all files matching the glob path. The static part of the path
 * before the first segment containing a `*` is used as the base directory.
 */
const matchGlobAsync=async (globPath:string,skipDirs:Set<string>):Promise<string[]>=>{
    const parts=globPath.split(/[\\/]/);
    const globStart=parts.findIndex(p=>p.includes('*'));
    const baseParts=parts.slice(0,globStart);
    const base=baseParts.length?(baseParts.join('/')||'/'):'.';
    const patternParts=parts.slice(globStart);
    const pattern=patternParts.join('/');
    const maxDepth=pattern.includes('**')?Number.POSITIVE_INFINITY:patternParts.length;

    const files=await walkAsync(base,'',1,maxDepth,globToRegex(pattern),skipDirs);
    return files.sort((a,b)=>a.localeCompare(b));
}

/**
 * Walks directories concurrently and returns matching file paths. Only the readdir call holds a
 * concurrency slot so recursion can not deadlock. Results are sorted by the caller.
 */
const walkAsync=async (dir:string,rel:string,depth:number,maxDepth:number,reg:RegExp,skipDirs:Set<string>):Promise<string[]>=>{
    let entries:Dirent[];
    try{
        entries=await limitFsAsync(()=>readdir(dir,{withFileTypes:true}));
    }catch{
        return [];
    }
    const results=await Promise.all(entries.map(async (e):Promise<string[]>=>{
        const r=rel?`${rel}/${e.name}`:e.name;
        const full=join(dir,e.name);
        if(e.isDirectory()){
            return (depth<maxDepth && !skipDirs.has(e.name))?
                await walkAsync(full,r,depth+1,maxDepth,reg,skipDirs)
            :
                [];
        }
        return (e.isFile() && reg.test(r))?[full]:[];
    }));
    return results.flat();
}

/**
 * Converts a glob pattern to a regex. `**` followed by a slash matches zero or more directories,
 * `**` matches any characters and `*` matches any characters within a directory.
 */
const globToRegex=(pattern:string):RegExp=>{
    const src=pattern.split(/(\*\*\/|\*\*|\*)/).map(p=>(
        p==='**/'?
            '(?:.*/)?'
        :p==='**'?
            '.*'
        :p==='*'?
            '[^/]*'
        :
            escapeRegex(p)
    )).join('');
    return new RegExp(`^${src}$`);
}
