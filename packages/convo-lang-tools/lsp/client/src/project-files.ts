import { execFile } from 'child_process';
import * as path from 'path';
import { RelativePattern, workspace } from 'vscode';

const cacheMs=5000;
const maxBuffer=1024*1024*512;
const excludedDirReg=/(^|\/)(\.git|node_modules|dist|out|build)\//;

const cache=new Map<string,{time:number,files:Promise<string[]>}>();

/**
 * Returns the absolute paths of the files under the given directory. If `convo.ignoreGitIgnoredPaths`
 * is true, files are listed using git so git ignored files and folders are never walked. If git is
 * unavailable, or the setting is false, the workspace is scanned. The `.git`, `node_modules`,
 * `dist`, `out` and `build` folders are always excluded. Results are cached for a few seconds.
 */
export const getProjectFilesAsync=(root:string):Promise<string[]>=>{
    const ignoreGit=workspace.getConfiguration('convo').get<boolean>('ignoreGitIgnoredPaths',true);
    const key=`${ignoreGit?'git':'all'}:${root}`;
    const now=Date.now();
    const cached=cache.get(key);
    if(cached && now-cached.time<cacheMs){
        return cached.files;
    }

    const files=listFilesAsync(root,ignoreGit);
    cache.set(key,{time:now,files});
    files.catch(()=>cache.delete(key));
    return files;
}

const listFilesAsync=async (root:string,ignoreGit:boolean):Promise<string[]>=>{
    if(ignoreGit){
        const files=await listGitFilesAsync(root);
        if(files){
            return files;
        }
    }
    const found=await workspace.findFiles(
        new RelativePattern(root,'**/*'),
        '**/{.git,node_modules,dist,out,build}/**'
    );
    return found.filter(f=>f.scheme==='file').map(f=>f.fsPath);
}

/**
 * Lists tracked and untracked files that are not git ignored. Returns undefined if git fails, such
 * as when the directory is not in a git repository or git is not installed.
 */
const listGitFilesAsync=async (root:string):Promise<string[]|undefined>=>{
    try{
        const [files,deleted]=await Promise.all([
            runGitAsync(root,['ls-files','--cached','--others','--exclude-standard','-z']),
            runGitAsync(root,['ls-files','--deleted','-z']),
        ]);
        const deletedSet=new Set(deleted);
        return [...new Set(files)]
            .filter(f=>!deletedSet.has(f) && !excludedDirReg.test(f))
            .map(f=>path.join(root,f));
    }catch{
        return undefined;
    }
}

const runGitAsync=(cwd:string,args:string[]):Promise<string[]>=>new Promise((resolve,reject)=>{
    execFile('git',args,{cwd,maxBuffer},(err,stdout)=>{
        if(err){
            reject(err);
            return;
        }
        resolve(stdout.split('\0').filter(Boolean));
    });
});
