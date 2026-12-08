import { ConvoEditorFileSystem, convoEditorGlobToRegex, isConvoEditorGlob } from "@convo-lang/convo-lang";
import { Dirent } from "node:fs";
import { chmod, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

const defaultIgnoredDirs=['.git','node_modules'];

export interface NodeConvoEditorFileSystemOptions
{
    /**
     * If defined, writes, renames, deletes and mode changes outside of the root are rejected
     */
    rootPath?:string;
    /**
     * Directory names skipped when matching globs
     * @default ['.git','node_modules']
     */
    ignoredDirs?:string[];
}

/**
 * Node implementation of the file system used to read and commit editor transactions. Deleted
 * files are permanently removed.
 */
export class NodeConvoEditorFileSystem implements ConvoEditorFileSystem
{
    private readonly rootPath?:string;
    private readonly ignoredDirs:Set<string>;

    public constructor({
        rootPath,
        ignoredDirs=defaultIgnoredDirs,
    }:NodeConvoEditorFileSystemOptions={})
    {
        this.rootPath=rootPath?resolve(rootPath):undefined;
        this.ignoredDirs=new Set(ignoredDirs);
    }

    public async readFileAsync(path:string):Promise<string|undefined>
    {
        try{
            return await readFile(path,'utf8');
        }catch(ex){
            if(isNotFound(ex)){
                return undefined;
            }
            throw ex;
        }
    }

    public async writeFileAsync(path:string,content:string):Promise<void>
    {
        this.assertInsideRoot(path);
        await mkdir(dirname(path),{recursive:true});
        await writeFile(path,content,'utf8');
    }

    public async renameAsync(from:string,to:string):Promise<void>
    {
        this.assertInsideRoot(from);
        this.assertInsideRoot(to);
        if(await this.existsAsync(to)){
            throw new Error(`Target already exists - ${to}`);
        }
        await mkdir(dirname(to),{recursive:true});
        await rename(from,to);
    }

    public async deleteAsync(path:string):Promise<void>
    {
        this.assertInsideRoot(path);
        await rm(path,{recursive:true});
    }

    public async setModeAsync(path:string,mode:string):Promise<void>
    {
        this.assertInsideRoot(path);
        const apply=parseFileMode(mode);
        if(!apply){
            throw new Error(`Invalid mode - ${mode}`);
        }
        const s=await stat(path);
        await chmod(path,apply(s.mode&0o7777));
    }

    public async existsAsync(path:string):Promise<boolean>
    {
        try{
            await stat(path);
            return true;
        }catch{
            return false;
        }
    }

    /**
     * Returns the sorted paths of files matching the glob. The static part of the glob before the
     * first glob segment is used as the base directory.
     */
    public async matchFilesAsync(glob:string):Promise<string[]>
    {
        const normalized=glob.replace(/\\/g,'/');
        const parts=normalized.split('/');
        const globStart=parts.findIndex(p=>isConvoEditorGlob(p));
        if(globStart===-1){
            return await this.existsAsync(glob)?[glob]:[];
        }

        const baseParts=parts.slice(0,globStart);
        const base=baseParts.join('/')||(normalized.startsWith('/')?'/':'');
        const maxDepth=parts.slice(globStart).includes('**') || normalized.includes('**')?
            Number.POSITIVE_INFINITY
        :
            parts.length-globStart;

        const reg=convoEditorGlobToRegex(normalized);
        const files=await this.walkAsync(base||'.',base,1,maxDepth,reg);
        files.sort((a,b)=>a.localeCompare(b));
        return glob.includes('\\')?files.map(f=>f.replace(/\//g,'\\')):files;
    }

    private async walkAsync(dir:string,prefix:string,depth:number,maxDepth:number,reg:RegExp):Promise<string[]>
    {
        let entries:Dirent[];
        try{
            entries=await readdir(dir,{withFileTypes:true});
        }catch{
            return [];
        }
        const results=await Promise.all(entries.map(async (e):Promise<string[]>=>{
            const path=prefix?(prefix.endsWith('/')?`${prefix}${e.name}`:`${prefix}/${e.name}`):e.name;
            if(e.isDirectory()){
                return (depth<maxDepth && !this.ignoredDirs.has(e.name))?
                    await this.walkAsync(join(dir,e.name),path,depth+1,maxDepth,reg)
                :
                    [];
            }
            return (e.isFile() && reg.test(path))?[path]:[];
        }));
        return results.flat();
    }

    private assertInsideRoot(path:string)
    {
        if(!this.rootPath){
            return;
        }
        const rel=relative(this.rootPath,resolve(path));
        if(!rel || rel.split(/[\\/]/)[0]==='..' || isAbsolute(rel)){
            throw new Error(`Path must be inside of the project root - ${path}`);
        }
    }
}

const isNotFound=(ex:unknown):boolean=>(ex as {code?:string})?.code==='ENOENT';

/**
 * Parses an octal mode or a simple symbolic mode such as `+x` or `-w`. Symbolic modes apply to
 * all users. Returns a function that converts the current mode into the new mode.
 */
const parseFileMode=(mode:string):((current:number)=>number)|undefined=>{
    if(/^[0-7]{3,4}$/.test(mode)){
        const value=parseInt(mode,8);
        return ()=>value;
    }
    const match=/^([+-])([rwx]+)$/.exec(mode);
    if(!match){
        return undefined;
    }
    let bits=0;
    for(const c of match[2]??''){
        bits|=c==='r'?0o444:c==='w'?0o222:0o111;
    }
    return match[1]==='+'?current=>current|bits:current=>current&~bits;
}
