import { ConvoProjectConfig, convoProjectConfigFileName, isConvoProjectPath, resolveConvoProjectPath } from '@convo-lang/convo-lang';
import * as fs from 'fs';
import * as path from 'path';
import { EventEmitter, ExtensionContext, Uri, workspace } from 'vscode';
import type { ConvoExt } from './ConvoExt.js';

/**
 * Project configs keyed by workspace folder path
 */
const cache=new Map<string,ConvoProjectConfig>();

/**
 * Fires when a `convo-config.json` file or the workspace folders change
 */
export const projectConfigChangeEmitter=new EventEmitter<void>();

/**
 * Registers a file watcher that clears cached project configs when a `convo-config.json` file
 * changes so changes are applied without reloading the window.
 */
export const registerProjectConfig=(context:ExtensionContext,ext:ConvoExt)=>{
    const watcher=workspace.createFileSystemWatcher(`**/${convoProjectConfigFileName}`);
    const clear=()=>{
        cache.clear();
        projectConfigChangeEmitter.fire();
    }
    context.subscriptions.push(
        watcher,
        projectConfigChangeEmitter,
        watcher.onDidChange(clear),
        watcher.onDidCreate(clear),
        watcher.onDidDelete(clear),
        workspace.onDidChangeWorkspaceFolders(clear),
    );
}

/**
 * Returns the path of the workspace folder containing the uri, falling back to the first workspace folder
 */
export const getWorkspaceRoot=(uri?:Uri):string|undefined=>(
    (uri?workspace.getWorkspaceFolder(uri):undefined)??workspace.workspaceFolders?.[0]
)?.uri.fsPath;

/**
 * Returns the project config for the given uri. The workspace folder of the uri and its parents
 * are searched for a `convo-config.json` file. If found the directory of the config file is used
 * as the project root, otherwise the workspace folder is used.
 */
export const getConvoProjectConfig=(uri?:Uri):ConvoProjectConfig|undefined=>{
    const root=getWorkspaceRoot(uri);
    if(!root){
        return undefined;
    }
    let config=cache.get(root);
    if(!config){
        config=loadProjectConfig(root);
        cache.set(root,config);
    }
    return config;
}

const loadProjectConfig=(root:string):ConvoProjectConfig=>{
    let dir=root;
    while(true){
        const file=path.join(dir,convoProjectConfigFileName);
        if(fs.existsSync(file)){
            try{
                return {...JSON.parse(fs.readFileSync(file,'utf8')),path:dir};
            }catch(ex){
                console.error(`Failed to read ${file}`,ex);
                return {path:root};
            }
        }
        const parent=path.dirname(dir);
        if(parent===dir){
            return {path:root};
        }
        dir=parent;
    }
}

/**
 * Resolves a path written in a convo file. `@/` and `@(ALIAS_NAME)/` paths are resolved from the
 * project root and other paths are resolved relative to baseDir. Throws if an alias is not defined.
 */
export const resolveConvoPath=(p:string,baseDir:string,uri?:Uri):string=>{
    if(isConvoProjectPath(p)){
        const config=getConvoProjectConfig(uri);
        return path.resolve(resolveConvoProjectPath(p,config?.path??baseDir,config?.importAliases));
    }
    return baseDir?path.resolve(baseDir,p):p;
}
