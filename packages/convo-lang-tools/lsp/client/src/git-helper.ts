import { Extension, Uri, extensions } from "vscode";
import { API as BuiltInGitApi, GitExtension, Repository } from './git.js';

export const isIgnoredAsync=async (path:string):Promise<boolean>=>{
    const api=await getBuiltInGitApiAsync();
    if(!api){
        return false;
    }
    const repo=api.repositories?.[0];
    if(!repo){
        return false;
    }

    const ignored=await repo.checkIgnore([path]);

    return ignored.size?true:false;

}

export const getBuiltInGitApiAsync=async ():Promise<BuiltInGitApi|undefined>=>{
    try{
        const extension=extensions.getExtension('vscode.git') as Extension<GitExtension>;
        if(extension!==undefined){
            const gitExtension=extension.isActive?extension.exports:await extension.activate();
            return gitExtension.getAPI(1);
        }else{
            return undefined;
        }
    }catch{
        return undefined;
    }
}

/**
 * Stages the given paths using the built-in git extension. Deleted paths are staged as deletions.
 * Paths outside of a git repository are skipped. Failures are logged and never thrown.
 */
export const stagePathsAsync=async (paths:string[]):Promise<void>=>{
    const api=await getBuiltInGitApiAsync();
    if(!api){
        return;
    }

    const groups=new Map<Repository,string[]>();
    for(const p of new Set(paths)){
        const repo=api.getRepository(Uri.file(p));
        if(repo){
            const list=groups.get(repo)??[];
            list.push(p);
            groups.set(repo,list);
        }
    }

    for(const [repo,list] of groups){
        try{
            await repo.add(list);
        }catch{
            // one bad path, such as an ignored file, fails the whole batch so retry each path
            for(const p of list){
                try{
                    await repo.add([p]);
                }catch(ex){
                    console.error(`Failed to stage ${p}`,ex);
                }
            }
        }
    }
}
