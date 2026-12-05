import { convoStdImportNames } from '@convo-lang/convo-lang';
import * as fs from 'fs/promises';
import * as path from 'path';
import { CompletionItem, CompletionItemKind, ExtensionContext, Range, TextDocument, languages } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { getConvoProjectConfig } from './project-config.js';
import { stdImportOverrideDir } from './std-import-override.js';

const stdImportReg=/(^|\s)@import\s+std:\/\/(\S*)$/;

/**
 * Registers a completion provider that suggests std import names after `@import std://`. Names
 * include the built-in std imports and custom imports defined as files in the std override
 * directory of the project.
 */
export const registerStdImportCompletion=(context:ExtensionContext,ext:ConvoExt)=>{
    context.subscriptions.push(languages.registerCompletionItemProvider(
        {language:'source.convo'},
        {
            provideCompletionItems:async (document:TextDocument,position)=>{
                const prefix=document.lineAt(position.line).text.substring(0,position.character);
                const match=stdImportReg.exec(prefix);
                if(!match){
                    return [];
                }

                const query=match[2]??'';
                const range=new Range(position.line,position.character-query.length,position.line,position.character);

                const projectRoot=getConvoProjectConfig(document.uri)?.path;
                const custom=projectRoot?await getCustomNamesAsync(path.join(projectRoot,stdImportOverrideDir)):[];
                const names=[...new Set([...convoStdImportNames,...custom])];

                return names.map((name,i)=>{
                    const item=new CompletionItem(name,CompletionItemKind.Module);
                    item.range=range;
                    item.sortText=i.toString().padStart(4,'0');
                    return item;
                });
            }
        },
        '/'
    ));
}

/**
 * Returns the names of all files in the given directory relative to the directory using forward
 * slashes. Returns an empty array if the directory does not exist.
 */
const getCustomNamesAsync=async (dir:string,prefix=''):Promise<string[]>=>{
    let entries;
    try{
        entries=await fs.readdir(dir,{withFileTypes:true});
    }catch{
        return [];
    }

    const names:string[]=[];
    for(const entry of entries){
        if(entry.isDirectory()){
            names.push(...await getCustomNamesAsync(path.join(dir,entry.name),`${prefix}${entry.name}/`));
        }else if(entry.isFile()){
            names.push(`${prefix}${entry.name}`);
        }
    }
    return names.sort();
}
