import { ConvoStdImportOverride, convoStdImportNames, convoStdImportPrefix, getStdConvoImportAsync } from '@convo-lang/convo-lang';
import { ConvoCli, ConvoCliConfig, ConvoCliOptions, createConvoCliAsync, initConvoCliAsync } from '@convo-lang/convo-lang-cli';
import { getErrorMessage } from '@iyio/common';
import { existsSync } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ExtensionContext, Uri, commands, window, workspace } from 'vscode';
import type { ConvoExt } from './ConvoExt.js';
import { getConvoProjectConfig } from './project-config.js';

/**
 * Directory, relative to the project root, containing overrides of `std://` imports
 */
export const stdImportOverrideDir='.convo/std';

/**
 * Registers the `convo.override-std-import` command. The command copies a built-in `std://`
 * import to the std override directory of the project so it can be customized, then opens it.
 */
export const registerStdImportOverride=(context:ExtensionContext,ext:ConvoExt)=>{
    context.subscriptions.push(commands.registerCommand('convo.override-std-import',overrideStdImportAsync));
}

/**
 * Reads std import overrides from the std override directory of the project root. Overrides are
 * read from disk each time an import is loaded.
 */
const stdImportOverride:ConvoStdImportOverride={
    async getOverrideAsync(name,{projectRoot}){
        const file=getOverrideFile(name,projectRoot);
        if(!file){
            return undefined;
        }
        try{
            return await fs.readFile(file,'utf8');
        }catch{
            return undefined;
        }
    },
}

/**
 * Adds the std import override provider of the extension to the given CLI options
 */
export const withStdImportOverrides=(options:ConvoCliOptions):ConvoCliOptions=>({
    ...options,
    stdImportOverrides:[...(options.stdImportOverrides??[]),stdImportOverride],
});

/**
 * Same as `createConvoCliAsync` with std import overrides enabled
 */
export const createExtConvoCliAsync=(options:ConvoCliOptions):Promise<ConvoCli>=>{
    return createConvoCliAsync(withStdImportOverrides(options));
}

/**
 * Same as `initConvoCliAsync` with std import overrides enabled
 */
export const initExtConvoCliAsync=(options:ConvoCliOptions):Promise<ConvoCliConfig>=>{
    return initConvoCliAsync(withStdImportOverrides(options));
}

/**
 * Returns the path of the override file of a `std://` import if the file exists
 * @param importPath Import path including the `std://` prefix
 */
export const getStdImportOverrideFile=(importPath:string,uri?:Uri):string|undefined=>{
    const root=getConvoProjectConfig(uri)?.path;
    const file=getOverrideFile(importPath.substring(convoStdImportPrefix.length),root);
    return (file && existsSync(file))?file:undefined;
}

/**
 * Returns the path of the override file of a std import name. Names resolving outside of the
 * std override directory are rejected.
 */
const getOverrideFile=(name:string,projectRoot:string|undefined):string|undefined=>{
    if(!name || !projectRoot){
        return undefined;
    }
    const dir=path.resolve(projectRoot,stdImportOverrideDir);
    const file=path.resolve(dir,name);
    return file.startsWith(dir+path.sep)?file:undefined;
}

/**
 * Returns the name of the std import on the line of the cursor of the active editor
 */
const getStdImportAtCursor=():string|undefined=>{
    const editor=window.activeTextEditor;
    if(!editor){
        return undefined;
    }
    const line=editor.document.lineAt(editor.selection.active.line).text;
    return /@import\s+std:\/\/(\S+)/.exec(line)?.[1];
}

const overrideStdImportAsync=async (arg?:unknown)=>{
    let name=typeof arg==='string'?arg:getStdImportAtCursor();
    if(!name){
        name=await window.showQuickPick([...convoStdImportNames],{placeHolder:'Select a std import to override'});
    }
    if(!name){
        return;
    }
    if(name.startsWith(convoStdImportPrefix)){
        name=name.substring(convoStdImportPrefix.length);
    }

    const projectRoot=getConvoProjectConfig(window.activeTextEditor?.document.uri)?.path;
    const file=getOverrideFile(name,projectRoot);
    if(!file){
        void window.showWarningMessage(projectRoot?`Invalid std import name - ${name}`:'Open a workspace folder to override std imports');
        return;
    }

    try{
        if(!existsSync(file)){
            const mod=await getStdConvoImportAsync(name);
            if(!mod?.convo){
                void window.showWarningMessage(`std://${name} does not have convo source that can be overridden`);
                return;
            }
            await fs.mkdir(path.dirname(file),{recursive:true});
            await fs.writeFile(file,`${mod.convo}\n`,'utf8');
        }
        await window.showTextDocument(await workspace.openTextDocument(Uri.file(file)),{preview:false});
    }catch(ex){
        void window.showErrorMessage(`Failed to override std://${name}. ${getErrorMessage(ex)}`);
    }
}
