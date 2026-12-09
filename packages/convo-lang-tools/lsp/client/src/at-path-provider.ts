import * as path from 'path';
import { CompletionItem, CompletionItemKind, DocumentLink, ExtensionContext, Position, Range, TextDocument, Uri, languages } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { getFuzzyScore, getSearchablePath, getSortText, isHiddenByPath } from './autocomplete-provider.js';
import { getConvoProjectConfig, resolveConvoPath } from './project-config.js';
import { getProjectFilesAsync } from './project-files.js';

/**
 * Matches `@/` and `@(ALIAS_NAME)/` paths. Group 1 is the character before the path and group 2
 * is the path.
 */
const atPathReg=/(^|[\s("'`])(@(?:\([\w-]+\))?\/[^\s"'`<>()]*)/g;

/**
 * Same as `atPathReg` but anchored to the end of the text
 */
const atPathEndReg=/(^|[\s("'`])(@(?:\([\w-]+\))?\/[^\s"'`<>()]*)$/;

/**
 * Matches the `@/` or `@(ALIAS_NAME)/` prefix of a path. Group 1 is the alias name.
 */
const atPathPrefixReg=/^@(?:\(([\w-]+)\))?\//;

const importLineReg=/^[ \t]*@import\b/;
const trailingPunctuationReg=/[.,;:!?]+$/;

/**
 * Registers path autocomplete and links for `@/` and `@(ALIAS_NAME)/` paths written anywhere in a
 * convo file. `@import` lines are handled by the import autocomplete and link providers.
 */
export const registerAtPathProvider=(context:ExtensionContext,ext:ConvoExt)=>{
    context.subscriptions.push(
        languages.registerCompletionItemProvider(
            {language:'source.convo'},
            {provideCompletionItems:provideCompletionItemsAsync},
            '/',
            '.'
        ),
        languages.registerDocumentLinkProvider(
            {language:'source.convo'},
            {provideDocumentLinks}
        ),
    );
}

const provideCompletionItemsAsync=async (document:TextDocument,position:Position):Promise<CompletionItem[]>=>{
    const linePrefix=document.lineAt(position.line).text.substring(0,position.character);
    if(importLineReg.test(linePrefix)){
        return [];
    }

    const token=atPathEndReg.exec(linePrefix)?.[2];
    const prefixMatch=token?atPathPrefixReg.exec(token):null;
    if(!token || !prefixMatch){
        return [];
    }
    const prefix=prefixMatch[0];
    const query=token.substring(prefix.length);

    const projectRoot=getConvoProjectConfig(document.uri)?.path;
    if(!projectRoot){
        return [];
    }

    let base:string;
    try{
        base=prefixMatch[1]?
            resolveConvoPath(prefix,'',document.uri)
        :
            projectRoot;
    }catch{
        // undefined alias
        return [];
    }
    const basePrefix=base.endsWith(path.sep)?base:`${base}${path.sep}`;

    const files=await getProjectFilesAsync(projectRoot);
    const range=new Range(position.line,position.character-token.length,position.line,position.character);

    const items:CompletionItem[]=[];
    for(const file of files){
        if(!file.startsWith(basePrefix)){
            continue;
        }
        const rel=file.substring(basePrefix.length).split(path.sep).join('/');
        if(isHiddenByPath(rel)){
            continue;
        }
        const score=getFuzzyScore(getSearchablePath(rel),query);
        if(score===Number.NEGATIVE_INFINITY){
            continue;
        }

        const label=`${prefix}${rel}`;
        const item=new CompletionItem(label,CompletionItemKind.File);
        item.range=range;
        item.insertText=label;
        item.sortText=getSortText(score,rel);
        items.push(item);
    }
    return items;
}

const provideDocumentLinks=(document:TextDocument):DocumentLink[]=>{
    const links:DocumentLink[]=[];
    const dir=document.uri.scheme==='file'?path.dirname(document.uri.fsPath):'';

    for(let line=0;line<document.lineCount;line++){
        const text=document.lineAt(line).text;
        if(!text.includes('@') || importLineReg.test(text)){
            continue;
        }
        for(const match of text.matchAll(atPathReg)){
            const p=(match[2]??'').replace(trailingPunctuationReg,'');
            if(p.length<=(atPathPrefixReg.exec(p)?.[0].length??0)){
                continue;
            }
            const start=(match.index??0)+(match[1]?.length??0);
            try{
                links.push(new DocumentLink(
                    new Range(line,start,line,start+p.length),
                    Uri.file(resolveConvoPath(p,dir,document.uri))
                ));
            }catch{
                // undefined alias
            }
        }
    }
    return links;
}
