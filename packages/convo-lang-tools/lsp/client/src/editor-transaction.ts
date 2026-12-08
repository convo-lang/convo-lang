import { ConvoEditorFileSystem, ConvoEditorOperation, ConvoEditorPreviewFile, ConvoEditorStep, ConvoEditorTransaction, ConvoEditorTransactionResult, ConvoMessage, commitConvoEditorTransactionAsync, convoRoles, getConvoEditorSteps, getConvoEditorTransactionForBlock, isConvoEditorGlob, parseConvoCode, previewConvoEditorTransactionAsync } from '@convo-lang/convo-lang';
import * as fs from 'fs/promises';
import * as path from 'path';
import { EventEmitter, ExtensionContext, RelativePattern, TextDocument, Uri, WorkspaceEdit, commands, env, window, workspace } from 'vscode';
import type { ConvoExt } from './ConvoExt.js';
import { getCodeBlockAppliedStatus, markCodeBlocksApplied } from './code-block-applied.js';
import { OutputTagBase, OutputTagCodeLensArgs, outputPreviewChangeEmitter, outputPreviewContent, readFileContentAsync, stageConvoDocumentAsync, writeFileContentAsync } from './code-block-lib.js';
import { parseFileMode } from './file-op-lib.js';
import { stagePathsAsync } from './git-helper.js';
import { resolveConvoPath } from './project-config.js';
import { requireSavedDocument } from './util.js';

const contentOperationTypes:string[]=['write','append','prepend','find-replace'];

/**
 * Failure messages of transactions keyed by `{documentUri}::{transactionKey}`
 */
const failures=new Map<string,string>();

let setModeWarned=false;

/**
 * Fires with the URI of a convo document when a transaction of the document is applied or fails
 */
export const editorTransactionChangeEmitter=new EventEmitter<Uri>();

/**
 * File system used to read and commit editor transactions. Files are read from open editors
 * when possible, written through open editors and deleted files are moved to the trash. Paths
 * outside of the workspace folder are rejected.
 */
export class VsCodeConvoEditorFileSystem implements ConvoEditorFileSystem
{
    private readonly root:string|undefined;

    public constructor(root:string|undefined)
    {
        this.root=root;
    }

    public readFileAsync(p:string):Promise<string|undefined>
    {
        return readFileContentAsync(p);
    }

    public async writeFileAsync(p:string,content:string):Promise<void>
    {
        this.assertInside(p);
        if(!await writeFileContentAsync(p,content)){
            throw new Error(`Failed to write ${p}`);
        }
    }

    public async renameAsync(from:string,to:string):Promise<void>
    {
        this.assertInside(from);
        this.assertInside(to);
        await fs.mkdir(path.dirname(to),{recursive:true});
        const edit=new WorkspaceEdit();
        edit.renameFile(Uri.file(from),Uri.file(to),{overwrite:false});
        if(!await workspace.applyEdit(edit)){
            throw new Error(`Failed to rename ${from} to ${to}`);
        }
    }

    public async deleteAsync(p:string):Promise<void>
    {
        this.assertInside(p);
        await workspace.fs.delete(Uri.file(p),{recursive:true,useTrash:true});
    }

    public async setModeAsync(p:string,mode:string):Promise<void>
    {
        this.assertInside(p);
        if(process.platform==='win32'){
            if(!setModeWarned){
                setModeWarned=true;
                void window.showWarningMessage('setMode is not supported on Windows and was skipped');
            }
            return;
        }
        const apply=parseFileMode(mode);
        if(!apply){
            throw new Error(`Invalid mode - ${mode}`);
        }
        const stat=await fs.stat(p);
        await fs.chmod(p,apply(stat.mode&0o7777));
    }

    public async existsAsync(p:string):Promise<boolean>
    {
        try{
            await workspace.fs.stat(Uri.file(p));
            return true;
        }catch{
            return false;
        }
    }

    /**
     * Matches files using `workspace.findFiles` with a base directory of the static part of the
     * glob. `**.ts` is treated as `**\/*.ts`. Matches respect `files.exclude`.
     */
    public async matchFilesAsync(glob:string):Promise<string[]>
    {
        const parts=glob.split(path.sep).join('/').replace(/\*\*(?=[^/])/g,'**/*').split('/');
        const globStart=parts.findIndex(p=>isConvoEditorGlob(p));
        if(globStart===-1){
            return await this.existsAsync(glob)?[glob]:[];
        }
        const base=parts.slice(0,globStart).join('/')||'/';
        if(this.root && !isInside(this.root,base,true)){
            throw new Error(`Path must be inside of the workspace folder - ${glob}`);
        }
        const files=await workspace.findFiles(new RelativePattern(Uri.file(base),parts.slice(globStart).join('/')));
        return files.map(f=>f.fsPath).filter(f=>!this.root || isInside(this.root,f));
    }

    private assertInside(p:string)
    {
        if(this.root && !isInside(this.root,p)){
            throw new Error(`Path must be inside of the workspace folder - ${p}`);
        }
    }
}

const isInside=(root:string,p:string,allowRoot=false):boolean=>{
    const rel=path.relative(root,p);
    if(!rel){
        return allowRoot;
    }
    return rel.split(/[\\/]/)[0]!=='..' && !path.isAbsolute(rel);
}

/**
 * Creates a file system for the transactions of the given convo document
 */
export const createEditorFileSystem=(uri:Uri):VsCodeConvoEditorFileSystem=>{
    return new VsCodeConvoEditorFileSystem(workspace.getWorkspaceFolder(uri)?.uri.fsPath);
}

export const getDocumentMessages=(doc:TextDocument):ConvoMessage[]=>{
    return parseConvoCode(doc.getText(),{enableCodeBlocks:true}).result??[];
}

/**
 * Returns the transactions and scripts of the document in the order they are applied. Paths are
 * resolved relative to the document or from the project root.
 */
export const getDocumentEditorSteps=(doc:TextDocument,messages:ConvoMessage[]=getDocumentMessages(doc)):ConvoEditorStep[]=>{
    const dir=doc.uri.scheme==='file'?path.dirname(doc.uri.fsPath):'';
    return getConvoEditorSteps(messages,{
        resolvePath:p=>{
            const r=resolveConvoPath(p,dir,doc.uri);
            if(!path.isAbsolute(r)){
                throw new Error(`Unable to resolve path - ${p}`);
            }
            return r;
        },
    });
}

export const getStepTransactions=(steps:ConvoEditorStep[]):ConvoEditorTransaction[]=>{
    return steps.flatMap(s=>s.type==='transaction'?[s.transaction]:[]);
}

export const isContentOperation=(op:ConvoEditorOperation):boolean=>contentOperationTypes.includes(op.type);

/**
 * Returns a short description of an operation
 */
export const getOperationLabel=(op:ConvoEditorOperation):string=>{
    switch(op.type){
        case 'rename':
            return `rename ${path.basename(op.path)} → ${path.basename(op.destPath??'')}`;
        case 'setMode':
            return `setMode ${op.mode??''} ${path.basename(op.path)}`;
        case 'flush':
            return 'flush';
        default:
            return `${op.type} ${path.basename(op.path)||op.path}`;
    }
}

const getTransactionRefs=(uri:Uri,tx:ConvoEditorTransaction)=>{
    return tx.operations.flatMap(o=>o.block?[{documentUri:uri,index:o.block.index,codeBlock:o.block}]:[]);
}

/**
 * Returns true if every block of the transaction has been applied
 */
export const isTransactionApplied=(uri:Uri,tx:ConvoEditorTransaction):boolean=>{
    const refs=getTransactionRefs(uri,tx);
    return refs.length>0 && refs.every(r=>getCodeBlockAppliedStatus(r)==='applied');
}

const getFailureKey=(uri:Uri,tx:ConvoEditorTransaction)=>`${uri.toString()}::${tx.key}`;

/**
 * Returns the error message of the last failed attempt to apply the transaction
 */
export const getTransactionFailure=(uri:Uri,tx:ConvoEditorTransaction):string|undefined=>{
    return failures.get(getFailureKey(uri,tx));
}

/**
 * Commits the transaction. Changed paths are staged when stage is true. Applied blocks are marked
 * as applied. No messages are displayed.
 */
export const applyTransactionAsync=async (uri:Uri,tx:ConvoEditorTransaction,stage=false):Promise<ConvoEditorTransactionResult>=>{
    const result=await commitConvoEditorTransactionAsync(tx,createEditorFileSystem(uri));
    if(stage && result.changedPaths.length){
        await stagePathsAsync(result.changedPaths);
    }
    const key=getFailureKey(uri,tx);
    if(result.success){
        failures.delete(key);
        markCodeBlocksApplied(getTransactionRefs(uri,tx));
    }else{
        failures.set(key,result.error.message);
    }
    editorTransactionChangeEmitter.fire(uri);
    return result;
}

const getErrorBlockText=(blockIndex:number|undefined)=>blockIndex===undefined?'':` at block #${blockIndex+1}`;

/**
 * Displays the result of applying a transaction
 */
export const reportTransactionResult=(result:ConvoEditorTransactionResult)=>{
    if(result.success){
        const w=result.writtenPaths.length;
        const other=result.changedPaths.length-w;
        void window.showInformationMessage(`Applied transaction · wrote ${w} file${w===1?'':'s'}${other>0?` · ${other} other change${other===1?'':'s'}`:''}`);
    }else{
        void window.showErrorMessage(`Transaction failed${getErrorBlockText(result.error.blockIndex)}: ${result.error.message}`);
    }
}

export interface ApplyEditorStepsOptions
{
    /**
     * If true changed paths are staged in git
     */
    stage?:boolean;
    /**
     * If true scripts run without a confirmation prompt
     */
    autoConfirmScripts?:boolean;
}

/**
 * Applies steps in order. Open and aborted transactions are skipped. Stops at the first
 * transaction that fails. Returns true if all steps were applied.
 */
export const applyEditorStepsAsync=async (uri:Uri,steps:ConvoEditorStep[],{stage=false,autoConfirmScripts=false}:ApplyEditorStepsOptions={}):Promise<boolean>=>{
    const written=new Set<string>();
    let committed=0;
    let skipped=0;
    for(const step of steps){
        if(step.type==='script'){
            await commands.executeCommand('convo.output-tag-execute-shell',{
                targetPath:step.block.attributes['script-name']??'script',
                index:step.block.index,
                codeBlock:step.block,
                documentUri:uri,
                autoConfirm:autoConfirmScripts,
            } satisfies OutputTagCodeLensArgs);
            continue;
        }
        const tx=step.transaction;
        if(tx.status==='open' || tx.status==='aborted'){
            skipped++;
            continue;
        }
        const r=await applyTransactionAsync(uri,tx,stage);
        if(!r.success){
            void window.showErrorMessage(`Transaction failed${getErrorBlockText(r.error.blockIndex)}: ${r.error.message}. Stopped applying.`);
            return false;
        }
        committed++;
        for(const p of r.writtenPaths){
            written.add(p);
        }
    }
    void window.showInformationMessage(`Applied ${committed} transaction${committed===1?'':'s'} · wrote ${written.size} file${written.size===1?'':'s'}${skipped?` · skipped ${skipped} open or aborted`:''}`);
    return true;
}

const getAppliedWarning=(count:number)=>(
    `⚠ ${count} transaction${count===1?' has':'s have'} already been applied. Applying again will likely fail since replaced content no longer exists.`
);

/**
 * Applies every transaction and runs every script of the convo document after a single confirmation
 */
export const applyAllInFileAsync=async (uri?:Uri):Promise<void>=>{
    const doc=uri?await workspace.openTextDocument(uri):window.activeTextEditor?.document;
    if(doc?.languageId!=='source.convo'){
        void window.showInformationMessage('Open a convo file to apply its transactions');
        return;
    }
    if(!requireSavedDocument(doc.uri)){
        return;
    }
    const steps=getDocumentEditorSteps(doc);
    const txs=getStepTransactions(steps);
    const scripts=steps.length-txs.length;
    if(!steps.length){
        void window.showInformationMessage('No file blocks, file operations or scripts found');
        return;
    }
    const applied=txs.filter(t=>isTransactionApplied(doc.uri,t)).length;
    const open=txs.filter(t=>t.status==='open').length;
    const detail=[
        applied?getAppliedWarning(applied):'',
        open?`${open} open transaction${open===1?' is':'s are'} not committed and will be skipped.`:'',
        scripts?`${scripts} script${scripts===1?'':'s'} will run.`:'',
    ].filter(Boolean).join('\n\n')||undefined;

    const action=await window.showWarningMessage(
        `Apply ${txs.length} transaction${txs.length===1?'':'s'} in ${path.basename(doc.uri.fsPath)}?`,
        {modal:true,detail},
        'Apply All and Stage',
        'Apply All',
    );
    if(action!=='Apply All and Stage' && action!=='Apply All'){
        return;
    }
    const stage=action==='Apply All and Stage';
    if(stage){
        await stageConvoDocumentAsync(doc.uri);
    }
    await applyEditorStepsAsync(doc.uri,steps,{stage,autoConfirmScripts:true});
}

/**
 * Applies a single transaction of the document after confirmation
 */
export const applyTransactionByKeyAsync=async (uri:Uri,key:string):Promise<void>=>{
    if(!requireSavedDocument(uri)){
        return;
    }
    const doc=await workspace.openTextDocument(uri);
    const tx=getStepTransactions(getDocumentEditorSteps(doc)).find(t=>t.key===key);
    if(!tx){
        void window.showErrorMessage('Unable to find the transaction. The document may have changed.');
        return;
    }
    if(tx.status!=='ready'){
        void window.showInformationMessage(`Only closed transactions can be applied. This transaction is ${tx.status}.${tx.error?` ${tx.error.message}`:''}`);
        return;
    }
    const lines=tx.operations.filter(o=>o.type!=='flush').map(o=>`#${(o.blockIndex??0)+1} ${getOperationLabel(o)}`);
    if(isTransactionApplied(uri,tx)){
        lines.unshift(getAppliedWarning(1),'');
    }
    const action=await window.showWarningMessage(
        'Apply transaction?',
        {modal:true,detail:lines.join('\n')},
        'Apply and Stage',
        'Apply',
    );
    if(action!=='Apply and Stage' && action!=='Apply'){
        return;
    }
    const stage=action==='Apply and Stage';
    if(stage){
        await stageConvoDocumentAsync(uri);
    }
    reportTransactionResult(await applyTransactionAsync(uri,tx,stage));
}

/**
 * Applies the transactions covering the last assistant message of the document and runs the
 * scripts of the message. Used by `Convo: Complete and Apply All`. Scripts ask for confirmation
 * unless `convo.alwaysRunOutputScripts` is true.
 */
export const applyLastAssistantStepsAsync=async (document:TextDocument,stage=false):Promise<void>=>{
    if(!requireSavedDocument(document.uri)){
        return;
    }
    const doc=await workspace.openTextDocument(document.uri);
    const messages=getDocumentMessages(doc);
    let assistantIndex=-1;
    for(let i=messages.length-1;i>=0;i--){
        if(messages[i]?.role===convoRoles.assistant){
            assistantIndex=i;
            break;
        }
    }
    const steps=getDocumentEditorSteps(doc,messages).filter(s=>(
        s.type==='script'?
            s.messageIndex===assistantIndex
        :
            s.transaction.messageIndexes.includes(assistantIndex)
    ));
    if(!steps.length){
        void window.showInformationMessage('No code blocks found in the last assistant message');
        return;
    }
    if(stage){
        await stageConvoDocumentAsync(doc.uri);
    }
    await applyEditorStepsAsync(doc.uri,steps,{stage});
}

/**
 * Returns the preview of the file targeted by a file block after its whole transaction is built.
 * Errors are displayed and undefined is returned if the transaction fails.
 */
export const getBlockPreviewFileAsync=async (tag:OutputTagBase):Promise<ConvoEditorPreviewFile|undefined>=>{
    const doc=await workspace.openTextDocument(tag.documentUri);
    const steps=getDocumentEditorSteps(doc);
    const tx=getConvoEditorTransactionForBlock(steps,tag.index);
    const op=tx?.operations.find(o=>o.blockIndex===tag.index);
    if(!tx || !op){
        void window.showErrorMessage(tx?.error?tx.error.message:'Unable to find the transaction of the block');
        return undefined;
    }
    const preview=await previewConvoEditorTransactionAsync(tx,createEditorFileSystem(doc.uri));
    if(!preview.success){
        void window.showErrorMessage(`Unable to preview the transaction of block #${tag.index+1}${getErrorBlockText(preview.error?.blockIndex)}. ${preview.error?.message??''}${isTransactionApplied(doc.uri,tx)?' The transaction has already been applied.':''}`);
        return undefined;
    }
    const file=(
        preview.files.find(f=>f.ranges.some(r=>r.operationId===op.id))??
        preview.files.find(f=>f.path===op.path || f.sourcePath===op.path)
    );
    if(!file){
        void window.showInformationMessage(`Block #${tag.index+1} does not change any files`);
    }
    return file;
}

/**
 * Opens a diff between the current file and the file after the transaction of the block is applied
 */
export const showOutputDiffAsync=async (tag:OutputTagBase):Promise<boolean>=>{
    if(!requireSavedDocument(tag.documentUri)){
        return false;
    }
    const file=await getBlockPreviewFileAsync(tag);
    if(!file){
        return false;
    }
    if(file.content===undefined){
        void window.showInformationMessage(`${path.basename(file.path)} is deleted by its transaction`);
        return false;
    }
    const previewUri=Uri.parse(`convo-output:${encodeURIComponent(file.path)}`);
    outputPreviewContent.set(previewUri.toString(),file.content);
    outputPreviewChangeEmitter.fire(previewUri);
    const leftUri=file.sourcePath?Uri.file(file.sourcePath):Uri.parse(`untitled:${file.path}`);
    await commands.executeCommand('vscode.diff',leftUri,previewUri,`Output Diff: ${path.basename(file.path)}`);
    return true;
}

/**
 * Copies the content of the file targeted by a file block after its whole transaction is built
 */
export const setClipboardUsingOutputTagAsync=async (tag:OutputTagBase):Promise<void>=>{
    if(!requireSavedDocument(tag.documentUri)){
        return;
    }
    const file=await getBlockPreviewFileAsync(tag);
    if(file?.content===undefined){
        return;
    }
    await env.clipboard.writeText(file.content);
    void window.showInformationMessage(`Copied output for ${path.basename(file.path)}`);
}

/**
 * Registers resources used by editor transactions
 */
export const registerEditorTransactions=(context:ExtensionContext,ext:ConvoExt)=>{
    context.subscriptions.push(editorTransactionChangeEmitter);
}
