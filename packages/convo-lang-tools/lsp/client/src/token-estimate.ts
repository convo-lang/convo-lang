import { getErrorMessage } from '@iyio/common';
import * as path from 'path';
import { CodeLens, Command, EventEmitter, ExtensionContext, ProgressLocation, Range, TextDocument, Uri, commands, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { getConvoProjectConfig } from './project-config.js';
import { createExtConvoCliAsync } from './std-import-override.js';

const charsPerToken=4;
const imageTokens=1000;
const importReg=/^@import[ \t]+\S/;

/**
 * Estimated token count of a conversation or import
 */
export interface TokenEstimate
{
    tokens:number;
    /**
     * Number of characters in the string values of the converted conversation, excluding images
     */
    chars:number;
    images:number;
    error?:string;
}

interface DocumentTokenEstimate
{
    total:TokenEstimate;
    /**
     * Estimates of imports keyed by import line
     */
    imports:Map<string,TokenEstimate>;
}

interface ImportLine
{
    /**
     * Occurrence index and text of the import line
     */
    key:string;
    line:number;
    text:string;
}

/**
 * Token estimates keyed by document URI
 */
const estimates=new Map<string,DocumentTokenEstimate>();

/**
 * Fires with the URI of a document when its token estimate changes
 */
export const tokenEstimateChangeEmitter=new EventEmitter<Uri>();

/**
 * Registers the `convo.estimate-tokens` command. The command converts the conversation to the
 * format of the target LLM and estimates tokens by dividing the character count of all string
 * values by 4. Images count as 1000 tokens. Each import of the document is also converted by
 * itself and estimated. Estimates are cleared when the document is edited or closed.
 */
export const registerTokenEstimate=(context:ExtensionContext,ext:ConvoExt)=>{
    const clear=(uri:Uri)=>{
        if(estimates.delete(uri.toString())){
            tokenEstimateChangeEmitter.fire(uri);
        }
    }
    context.subscriptions.push(
        tokenEstimateChangeEmitter,
        commands.registerCommand('convo.estimate-tokens',(uri?:Uri)=>estimateTokensAsync(ext,uri)),
        workspace.onDidChangeTextDocument(e=>{
            if(e.contentChanges.length){
                clear(e.document.uri);
            }
        }),
        workspace.onDidCloseTextDocument(doc=>clear(doc.uri)),
    );
}

/**
 * Returns a code lens for each import line of the document that has a token estimate
 */
export const getImportTokenEstimateLenses=(document:TextDocument):CodeLens[]=>{
    const estimate=estimates.get(document.uri.toString());
    if(!estimate){
        return [];
    }
    const lenses:CodeLens[]=[];
    for(const imp of getImportLines(document)){
        const e=estimate.imports.get(imp.key);
        if(e){
            lenses.push(new CodeLens(new Range(imp.line,0,imp.line,0),getEstimateCommand(e,document.uri)));
        }
    }
    return lenses;
}

/**
 * Returns the code lens command displaying the total token estimate of the document, or undefined
 * if the document has not been estimated
 */
export const getTotalTokenEstimateCommand=(document:TextDocument):Command|undefined=>{
    const estimate=estimates.get(document.uri.toString());
    return estimate?getEstimateCommand(estimate.total,document.uri):undefined;
}

const estimateTokensAsync=async (ext:ConvoExt,uri?:Uri):Promise<void>=>{
    const document=uri instanceof Uri?await workspace.openTextDocument(uri):window.activeTextEditor?.document;
    if(document?.languageId!=='source.convo'){
        void window.showWarningMessage('Token estimation requires a convo file');
        return;
    }
    if(document.isUntitled || document.uri.scheme!=='file' || document.isDirty){
        void window.showWarningMessage('Save the convo file before estimating tokens');
        return;
    }

    const version=document.version;
    const src=document.getText();
    const lines=getImportLines(document);

    await window.withProgress({
        location:ProgressLocation.Notification,
        title:'Estimating tokens',
        cancellable:true,
    },async (progress,token)=>{
        try{
            const {input,model}=await convertAsync(ext,document,src);
            const total=measure(input);
            const imports=new Map<string,TokenEstimate>();

            if(lines.length){
                const define=model?`> define\n__model=${JSON.stringify(model)}\n\n`:'';
                const baseline=measure((await convertAsync(ext,document,`${define}> user\n`)).input);
                for(const imp of lines){
                    if(token.isCancellationRequested){
                        return;
                    }
                    progress.report({message:imp.text});
                    try{
                        const r=await convertAsync(ext,document,`${define}${imp.text}\n\n> user\n`);
                        imports.set(imp.key,subtractEstimate(measure(r.input),baseline));
                    }catch(ex){
                        imports.set(imp.key,{tokens:0,chars:0,images:0,error:getErrorMessage(ex)});
                    }
                }
            }

            if(document.version!==version){
                return;
            }

            estimates.set(document.uri.toString(),{total,imports});
            tokenEstimateChangeEmitter.fire(document.uri);
        }catch(ex){
            void window.showErrorMessage(`Failed to estimate tokens. ${getErrorMessage(ex)}`);
        }
    });
}

/**
 * Converts the given source to the input format of the target LLM. Imports are resolved relative
 * to the given document. Returns the converted input and the model of the conversation.
 */
const convertAsync=async (ext:ConvoExt,document:TextDocument,src:string):Promise<{input:unknown,model?:string}>=>{
    const filePath=document.uri.fsPath;
    const cli=await createExtConvoCliAsync({
        config:ext.getCliConfig(),
        bufferOutput:true,
        exeCwd:path.dirname(filePath),
        sourcePath:filePath,
        projectConfig:getConvoProjectConfig(document.uri),
    });
    try{
        const convo=cli.convo;
        convo.append(src,{disableAutoFlatten:true,filePath});
        const flat=await convo.flattenAsync();
        const input=await convo.toModelInputAsync(flat);
        const model=flat.exe.sharedVars['__model'];
        return {input,model:typeof model==='string'?model:undefined};
    }finally{
        cli.dispose();
    }
}

/**
 * Counts the characters of all string values of the given value. Image parts and image data URLs
 * are counted as images instead of characters.
 */
const measure=(value:unknown):TokenEstimate=>{
    let chars=0;
    let images=0;
    const walk=(v:unknown)=>{
        if(typeof v==='string'){
            if(v.startsWith('data:image/')){
                images++;
            }else{
                chars+=v.length;
            }
        }else if(Array.isArray(v)){
            v.forEach(walk);
        }else if(v && typeof v==='object'){
            if(isImagePart(v as Record<string,unknown>)){
                images++;
                return;
            }
            Object.values(v).forEach(walk);
        }
    }
    walk(value);
    return createEstimate(chars,images);
}

const isImagePart=(v:Record<string,unknown>):boolean=>{
    const type=v['type'];
    return (
        (typeof type==='string' && type.includes('image')) ||
        (typeof v['image']==='object' && v['image']!==null) ||
        (typeof v['image_url']==='object' && v['image_url']!==null)
    );
}

const subtractEstimate=(a:TokenEstimate,b:TokenEstimate):TokenEstimate=>createEstimate(
    Math.max(0,a.chars-b.chars),
    Math.max(0,a.images-b.images),
);

const createEstimate=(chars:number,images:number):TokenEstimate=>({
    chars,
    images,
    tokens:Math.ceil(chars/charsPerToken)+images*imageTokens,
});

const getEstimateCommand=(e:TokenEstimate,uri:Uri):Command=>({
    title:e.error?'token estimate failed':`~${e.tokens.toLocaleString('en-US')} tokens`,
    tooltip:e.error??`${e.chars.toLocaleString('en-US')} chars / ${charsPerToken}${e.images?` + ${e.images} image${e.images===1?'':'s'} × ${imageTokens.toLocaleString('en-US')} tokens`:''}\nClick to estimate again`,
    command:'convo.estimate-tokens',
    arguments:[uri],
});

/**
 * Returns the import lines of the document. Keys include the occurrence index of the line text so
 * estimates follow import lines as the document is edited.
 */
const getImportLines=(document:TextDocument):ImportLine[]=>{
    const lines:ImportLine[]=[];
    const counts=new Map<string,number>();
    for(let i=0;i<document.lineCount;i++){
        const text=document.lineAt(i).text.trim();
        if(!importReg.test(text)){
            continue;
        }
        const n=counts.get(text)??0;
        counts.set(text,n+1);
        lines.push({key:`${n}:${text}`,line:i,text});
    }
    return lines;
}
