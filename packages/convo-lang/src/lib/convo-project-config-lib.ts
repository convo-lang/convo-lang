import { joinPaths, normalizePath } from "@iyio/common";
import { vfs, VfsCtrl } from "@iyio/vfs";
import { ConvoProjectConfig } from "./convo-types.js";

/**
 * Name of the project config file
 */
export const convoProjectConfigFileName='convo-config.json';

/**
 * Prefix of paths relative to the project root
 */
export const convoProjectRootPrefix='@/';

/**
 * Max number of alias expansions when resolving an import alias path
 */
export const maxConvoImportAliasDepth=20;

const aliasReg=/^@\(([^)/\\]+)\)\//;

export interface LoadConfigProjectConfigOptions
{
    basePath?:string;
    filename?:string;
    maxParentDepth?:number;
    vfs?:VfsCtrl;
}

export const loadConvoProjectConfigFromVfsAsync=async ({
    basePath='.',
    filename=convoProjectConfigFileName,
    maxParentDepth=255,
    vfs:vfsCtrl=vfs(),
}:LoadConfigProjectConfigOptions):Promise<ConvoProjectConfig|undefined>=>{
    basePath=normalizePath(basePath);
    let depth=0;
    while(depth<maxParentDepth){
        const configPath=joinPaths(basePath,filename);
        if(await vfsCtrl.getItemAsync(configPath)){
            const config=await vfsCtrl.readObjectAsync<ConvoProjectConfig>(configPath);
            if(config){
                config.path=basePath;
                return config;
            }
        }

        if(!basePath || basePath==='.' || basePath==='/'){
            break;
        }

        basePath=normalizePath(joinPaths(basePath,'..'));
        depth++;
    }
    return undefined;
}

/**
 * Returns true if the path starts with `@/` or `@(ALIAS_NAME)/`
 */
export const isConvoProjectPath=(path:string):boolean=>path.startsWith(convoProjectRootPrefix) || aliasReg.test(path);

const joinConvoAliasPath=(base:string,rest:string):string=>`${base.replace(/\/+$/,'')}/${rest.replace(/^\/+/,'')}`;

/**
 * Recursively replaces `@(ALIAS_NAME)/` prefixes with the alias values. Alias values must start
 * with `@/` or another alias. Throws if an alias is not defined, is invalid or the max alias
 * depth is reached.
 */
export const expandConvoImportAlias=(path:string,aliases:Record<string,string>|undefined):string=>{
    let depth=0;
    let match:RegExpExecArray|null;
    while(match=aliasReg.exec(path)){
        if(depth++>=maxConvoImportAliasDepth){
            throw new Error(`Max import alias depth of ${maxConvoImportAliasDepth} reached - ${path}`);
        }
        const name=match[1]??'';
        const value=aliases?.[name];
        if(value===undefined){
            throw new Error(`Import alias not defined - ${name}`);
        }
        if(!isConvoProjectPath(value)){
            throw new Error(`Invalid import alias (${name}). Alias values must start with @/ or @(ALIAS_NAME)/ - ${value}`);
        }
        path=joinConvoAliasPath(value,path.substring(match[0].length));
    }
    return path;
}

/**
 * Resolves `@/` and `@(ALIAS_NAME)/` paths to a full path using the project root. Other paths are
 * returned unchanged.
 */
export const resolveConvoProjectPath=(path:string,projectRoot:string,aliases?:Record<string,string>):string=>{
    if(!isConvoProjectPath(path)){
        return path;
    }
    const rest=expandConvoImportAlias(path,aliases).substring(convoProjectRootPrefix.length);
    return normalizePath(rest?joinPaths(projectRoot,rest):projectRoot);
}

/**
 * Converts a full path to a project root path starting with `@/`. Undefined is returned if the
 * path is outside of the project root.
 */
export const toConvoProjectPath=(fullPath:string,projectRoot:string):string|undefined=>{
    const p=normalizePath(fullPath.replace(/\\/g,'/'));
    const root=normalizePath(projectRoot.replace(/\\/g,'/')).replace(/\/+$/,'');
    if(p===root){
        return convoProjectRootPrefix;
    }
    return p.startsWith(`${root}/`)?`${convoProjectRootPrefix}${p.substring(root.length+1)}`:undefined;
}
