import { ConvoEditorOperation, ConvoEditorPreviewResult, ConvoEditorTransaction, previewConvoEditorTransactionAsync } from '@convo-lang/convo-lang';
import * as path from 'path';
import { CodeLens, CodeLensProvider, ConfigurationTarget, Disposable, EventEmitter, ExtensionContext, Position, Range, Selection, StatusBarAlignment, Tab, TabInputText, TabInputTextDiff, TextDocument, TextEditor, TextEditorRevealType, ThemeColor, Uri, commands, languages, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { outputPreviewChangeEmitter, outputPreviewContent, readFileContentAsync, stageConvoDocumentAsync } from './code-block-lib.js';
import { applyTransactionAsync, createEditorFileSystem, getDocumentEditorSteps, getStepTransactions, isContentOperation, reportTransactionResult } from './editor-transaction.js';
import { requireSavedDocument } from './util.js';

const reviewContextKey='convo.codeBlockReviewActive';

/**
 * Key of the review page that lists the file operations of a transaction
 */
const fileOpsPageKey='::file-ops::';

type ReviewStatus='pending'|'accepted'|'rejected';

interface ReviewStep
{
    op:ConvoEditorOperation;
    status:ReviewStatus;
}

interface BlockRange
{
    start:number;
    end:number;
}

/**
 * A single navigable change in the preview of a page
 */
interface ReviewChange
{
    step:ReviewStep;
    /**
     * Range of the change in the preview. Undefined if the operation has nothing to show.
     */
    range?:BlockRange;
}

interface ReviewPage
{
    content:string;
    changes:ReviewChange[];
    /**
     * Left side of the diff. Undefined for the file operations page.
     */
    baseUri?:Uri;
}

interface DiffCodeLensRestore
{
    value:boolean|undefined;
}

interface ReviewSession
{
    documentUri:Uri;
    /**
     * The transaction as defined in the document, including rejected operations
     */
    transaction:ConvoEditorTransaction;
    steps:ReviewStep[];
    /**
     * Paths of reviewed files. Ends with fileOpsPageKey if the transaction contains file operations.
     */
    pageKeys:string[];
    pageIndex:number;
    changeIndex:number;
    changes:ReviewChange[];
    /**
     * Preview of the transaction without rejected operations
     */
    preview?:ConvoEditorPreviewResult;
    previewUri?:Uri;
    diffCodeLens?:DiffCodeLensRestore;
}

/**
 * Registers the `convo.transaction-review` command and its navigation commands. The review steps
 * through the files changed by an editor transaction one file at a time using a single reused diff
 * tab. File operations are reviewed on a final page. Rejecting a block removes it from the
 * transaction and rebuilds the preview. Accepted blocks are committed as a single transaction.
 */
export const registerCodeBlockReview=(context:ExtensionContext,ext:ConvoExt)=>{
    const review=new TransactionReview();
    context.subscriptions.push(
        review,
        languages.registerCodeLensProvider({scheme:'convo-output'},review),
        commands.registerCommand('convo.transaction-review',(item?:{documentUri?:Uri,transaction?:ConvoEditorTransaction})=>(
            review.startAsync(item?.documentUri,item?.transaction?.key)
        )),
        commands.registerCommand('convo.code-block-review-next',()=>review.nextAsync()),
        commands.registerCommand('convo.code-block-review-previous',()=>review.previousAsync()),
        commands.registerCommand('convo.code-block-review-skip-file',()=>review.skipFileAsync()),
        commands.registerCommand('convo.code-block-review-toggle-accept',()=>review.toggleAcceptAsync()),
        commands.registerCommand('convo.code-block-review-set-status',(stepIndex:number,status:ReviewStatus)=>review.setStatusAsync(stepIndex,status)),
        commands.registerCommand('convo.code-block-review-goto',(changeIndex:number)=>review.gotoChange(changeIndex)),
        commands.registerCommand('convo.code-block-review-finish',()=>review.finishAsync()),
        commands.registerCommand('convo.code-block-review-cancel',()=>review.endAsync()),
        window.onDidChangeVisibleTextEditors(()=>review.decorate()),
    );
}

class TransactionReview implements CodeLensProvider, Disposable
{
    private session:ReviewSession|undefined;

    private readonly lensChangeEmitter=new EventEmitter<void>();
    public readonly onDidChangeCodeLenses=this.lensChangeEmitter.event;

    private readonly statusBar=window.createStatusBarItem(StatusBarAlignment.Left,100);

    private readonly labelType=window.createTextEditorDecorationType({
        isWholeLine:true,
        borderWidth:'1px 0 0 0',
        borderStyle:'dashed',
        borderColor:new ThemeColor('editorCodeLens.foreground'),
    });

    private readonly currentLabelType=window.createTextEditorDecorationType({
        isWholeLine:true,
        borderWidth:'2px 0 0 0',
        borderStyle:'solid',
        borderColor:new ThemeColor('focusBorder'),
    });

    private readonly currentRangeType=window.createTextEditorDecorationType({
        isWholeLine:true,
        backgroundColor:new ThemeColor('editor.rangeHighlightBackground'),
    });

    public dispose():void
    {
        void restoreDiffCodeLensAsync(this.session?.diffCodeLens);
        this.session=undefined;
        this.lensChangeEmitter.dispose();
        this.statusBar.dispose();
        this.labelType.dispose();
        this.currentLabelType.dispose();
        this.currentRangeType.dispose();
    }

    public provideCodeLenses(document:TextDocument):CodeLens[]
    {
        const s=this.session;
        if(!s || document.uri.toString()!==s.previewUri?.toString()){
            return [];
        }

        const canFinish=!s.steps.some(st=>st.status==='pending');
        const lenses:CodeLens[]=[];

        for(let i=0;i<s.changes.length;i++){
            const change=s.changes[i];
            if(!change){
                continue;
            }
            const step=change.step;
            const isCurrent=i===s.changeIndex;
            const stepIndex=s.steps.indexOf(step);
            const line=change.range?document.positionAt(change.range.start).line:0;
            const range=new Range(line,0,line,0);
            const add=(title:string,command:string,...args:any[])=>{
                lenses.push(new CodeLens(range,{title,command,arguments:args}));
            };

            add(getLabelText(change,isCurrent,s.preview),'');
            if(step.status!=='accepted'){
                add('✓ Accept','convo.code-block-review-set-status',stepIndex,'accepted');
            }
            if(step.status!=='rejected'){
                add('✗ Reject','convo.code-block-review-set-status',stepIndex,'rejected');
            }

            if(!isCurrent){
                add('Go to','convo.code-block-review-goto',i);
                continue;
            }

            add('◀ Previous','convo.code-block-review-previous');
            add('Next ▶','convo.code-block-review-next');
            add('Skip File','convo.code-block-review-skip-file');
            if(canFinish){
                add('Finish','convo.code-block-review-finish');
            }
            add('Cancel','convo.code-block-review-cancel');
        }

        return lenses;
    }

    public async startAsync(uri?:Uri,key?:string):Promise<void>
    {
        if(!(uri instanceof Uri) || !key){
            void window.showInformationMessage('Start a review from a transaction in the Transactions view');
            return;
        }
        if(!requireSavedDocument(uri)){
            return;
        }

        await this.endAsync();

        const doc=await workspace.openTextDocument(uri);
        const tx=getStepTransactions(getDocumentEditorSteps(doc)).find(t=>t.key===key);
        if(!tx){
            void window.showErrorMessage('Unable to find the transaction. The document may have changed.');
            return;
        }
        if(tx.status!=='ready'){
            void window.showInformationMessage(`Only closed transactions can be reviewed. This transaction is ${tx.status}.${tx.error?` ${tx.error.message}`:''}`);
            return;
        }

        const steps:ReviewStep[]=tx.operations.filter(o=>o.type!=='flush').map(op=>({op,status:'pending'}));
        if(!steps.length){
            void window.showInformationMessage('The transaction does not contain any operations');
            return;
        }

        const pageKeys=[...new Set(steps.filter(st=>isContentOperation(st.op)).map(st=>st.op.path))];
        if(steps.some(st=>!isContentOperation(st.op))){
            pageKeys.push(fileOpsPageKey);
        }

        const diffCodeLens=await enableDiffCodeLensAsync();

        this.session={
            documentUri:uri,
            transaction:tx,
            steps,
            pageKeys,
            pageIndex:0,
            changeIndex:0,
            changes:[],
            diffCodeLens,
        };
        await commands.executeCommand('setContext',reviewContextKey,true);
        await this.updatePreviewAsync();
        await this.showPageAsync(0,0);
    }

    public async nextAsync():Promise<void>
    {
        const s=this.session;
        if(!s){
            return;
        }
        if(s.changeIndex<s.changes.length-1){
            s.changeIndex++;
            this.showChange();
        }else if(s.pageIndex<s.pageKeys.length-1){
            await this.showPageAsync(s.pageIndex+1,0);
        }else{
            await this.finishAsync();
        }
    }

    public async previousAsync():Promise<void>
    {
        const s=this.session;
        if(!s){
            return;
        }
        if(s.changeIndex>0){
            s.changeIndex--;
            this.showChange();
        }else if(s.pageIndex>0){
            await this.showPageAsync(s.pageIndex-1,'last');
        }
    }

    public async skipFileAsync():Promise<void>
    {
        const s=this.session;
        if(!s){
            return;
        }
        if(s.pageIndex<s.pageKeys.length-1){
            await this.showPageAsync(s.pageIndex+1,0);
        }else{
            await this.finishAsync();
        }
    }

    public gotoChange(changeIndex:number):void
    {
        const s=this.session;
        if(!s || !s.changes[changeIndex]){
            return;
        }
        s.changeIndex=changeIndex;
        this.showChange();
    }

    /**
     * Sets the status of a step. Rejecting or un-rejecting a step rebuilds the preview since
     * rejected operations are removed from the transaction.
     */
    public async setStatusAsync(stepIndex:number,status:ReviewStatus):Promise<void>
    {
        const s=this.session;
        const step=s?.steps[stepIndex];
        if(!s || !step){
            return;
        }
        const wasRejected=step.status==='rejected';
        step.status=status;
        if(wasRejected===(status==='rejected')){
            this.refresh();
            return;
        }
        const current=s.changes[s.changeIndex]?.step??step;
        await this.updatePreviewAsync();
        if(this.session===s){
            await this.showPageAsync(s.pageIndex,current);
        }
    }

    public async toggleAcceptAsync():Promise<void>
    {
        const s=this.session;
        const step=s?.changes[s.changeIndex]?.step;
        if(!s || !step){
            return;
        }
        await this.setStatusAsync(s.steps.indexOf(step),step.status==='accepted'?'rejected':'accepted');
    }

    public async endAsync():Promise<void>
    {
        const s=this.session;
        if(!s){
            return;
        }
        for(const editor of this.getPreviewEditors()){
            editor.setDecorations(this.labelType,[]);
            editor.setDecorations(this.currentLabelType,[]);
            editor.setDecorations(this.currentRangeType,[]);
        }
        this.session=undefined;
        this.statusBar.hide();
        this.lensChangeEmitter.fire();
        await commands.executeCommand('setContext',reviewContextKey,false);
        if(s.previewUri){
            outputPreviewContent.delete(s.previewUri.toString());
            await closePreviewTabsAsync(s.previewUri);
        }
        await restoreDiffCodeLensAsync(s.diffCodeLens);
    }

    public decorate():void
    {
        const s=this.session;
        if(!s){
            return;
        }
        const current=s.changes[s.changeIndex]?.step;
        for(const editor of this.getPreviewEditors()){
            const doc=editor.document;
            const labels:Range[]=[];
            const currentLabels:Range[]=[];
            const currentRanges:Range[]=[];
            for(const change of s.changes){
                if(!change.range){
                    continue;
                }
                const lineRange=getLineRange(doc,change.range);
                const labelRange=doc.lineAt(lineRange.start.line).range;
                if(change.step===current){
                    currentLabels.push(labelRange);
                    currentRanges.push(lineRange);
                }else{
                    labels.push(labelRange);
                }
            }
            editor.setDecorations(this.labelType,labels);
            editor.setDecorations(this.currentLabelType,currentLabels);
            editor.setDecorations(this.currentRangeType,currentRanges);
        }
    }

    public async finishAsync():Promise<void>
    {
        const s=this.session;
        if(!s){
            return;
        }

        const pending=s.steps.filter(st=>st.status==='pending');
        const firstPending=pending[0];
        if(firstPending){
            void window.showInformationMessage(`${pending.length} block${pending.length===1?' is':'s are'} still pending. Accept or reject every block to finish.`);
            await this.showStepAsync(firstPending);
            return;
        }

        const error=s.preview?.success===false?s.preview.error:undefined;
        if(error){
            void window.showErrorMessage(`The transaction fails${error.blockIndex===undefined?'':` at block #${error.blockIndex+1}`}: ${error.message}. Reject or accept blocks until the transaction builds.`);
            const failing=s.steps.find(st=>st.op.id===error.operationId);
            if(failing){
                await this.showStepAsync(failing);
            }
            return;
        }

        const accepted=s.steps.filter(st=>st.status==='accepted');
        if(!accepted.length){
            void window.showInformationMessage('No blocks were accepted. Nothing was applied.');
            await this.endAsync();
            return;
        }

        const lines=s.pageKeys.map(k=>{
            const blocks=getPageSteps(s.steps,k).map(st=>`#${(st.op.blockIndex??0)+1} ${getStatusIcon(st.status)}`);
            return `${k===fileOpsPageKey?'File operations':path.basename(k)}: ${blocks.join(', ')}`;
        });

        const applyStage='Apply and Stage Accepted';
        const apply='Apply Accepted';
        const restart='Restart Review';
        const action=await window.showInformationMessage(
            `${accepted.length} of ${s.steps.length} blocks accepted. Apply changes?`,
            {modal:true,detail:lines.join('\n')},
            applyStage,
            apply,
            restart,
        );
        if(this.session!==s){
            return;
        }

        if(action===restart){
            await this.showPageAsync(0,0);
            return;
        }

        if(action!==applyStage && action!==apply){
            return;
        }

        const stage=action===applyStage;
        const tx=getActiveTransaction(s);
        await this.endAsync();
        if(stage){
            await stageConvoDocumentAsync(s.documentUri);
        }
        reportTransactionResult(await applyTransactionAsync(s.documentUri,tx,stage));
    }

    private async updatePreviewAsync():Promise<void>
    {
        const s=this.session;
        if(!s){
            return;
        }
        const preview=await previewConvoEditorTransactionAsync(getActiveTransaction(s),createEditorFileSystem(s.documentUri));
        if(this.session===s){
            s.preview=preview;
        }
    }

    private async showStepAsync(step:ReviewStep):Promise<void>
    {
        const s=this.session;
        if(s){
            await this.showPageAsync(s.pageKeys.indexOf(getStepPageKey(step)),step);
        }
    }

    /**
     * Shows the page at the given index. File pages show a diff of the file after the transaction
     * without rejected blocks. The file operations page lists each operation and the files it
     * matches. The change to select can be an index, the last change or the first change of a step.
     */
    private async showPageAsync(pageIndex:number,change:number|'last'|ReviewStep):Promise<void>
    {
        const s=this.session;
        const pageKey=s?.pageKeys[pageIndex];
        if(!s || !pageKey){
            return;
        }

        const isOps=pageKey===fileOpsPageKey;
        const pageSteps=getPageSteps(s.steps,pageKey);
        const page=isOps?buildOpsPage(pageSteps):await buildFilePageAsync(pageKey,pageSteps,s.preview);
        if(this.session!==s){
            return;
        }

        const previewUri=(isOps?
            Uri.from({scheme:'convo-output',path:'/File Operations',query:'review'})
        :
            Uri.file(pageKey).with({scheme:'convo-output',query:'review'})
        );
        const prevUri=s.previewUri;
        const changes=page.changes;

        s.pageIndex=pageIndex;
        s.changes=changes;
        s.previewUri=previewUri;
        s.changeIndex=(
            change==='last'?
                Math.max(0,changes.length-1)
            :typeof change==='number'?
                Math.min(change,Math.max(0,changes.length-1))
            :
                Math.max(0,changes.findIndex(c=>c.step===change))
        );

        outputPreviewContent.set(previewUri.toString(),page.content);
        outputPreviewChangeEmitter.fire(previewUri);

        if(prevUri && prevUri.toString()!==previewUri.toString()){
            outputPreviewContent.delete(prevUri.toString());
            await closePreviewTabsAsync(prevUri);
        }

        if(!getPreviewTabs(previewUri).length){
            if(page.baseUri){
                await commands.executeCommand(
                    'vscode.diff',
                    page.baseUri,
                    previewUri,
                    `Review: ${path.basename(pageKey)}`,
                    {preview:false},
                );
            }else{
                await window.showTextDocument(previewUri,{preview:false});
            }
        }

        await waitForContentAsync(previewUri,page.content);
        if(this.session!==s){
            return;
        }

        this.showChange();
    }

    private showChange():void
    {
        const s=this.session;
        if(!s){
            return;
        }
        const r=s.changes[s.changeIndex]?.range;
        for(const editor of this.getPreviewEditors()){
            const pos=r?editor.document.positionAt(r.start):new Position(0,0);
            editor.selection=new Selection(pos,pos);
            editor.revealRange(new Range(pos,pos),TextEditorRevealType.InCenter);
        }
        this.refresh();
    }

    private refresh():void
    {
        this.decorate();
        this.updateStatusBar();
        this.lensChangeEmitter.fire();
    }

    private updateStatusBar():void
    {
        const s=this.session;
        const current=s?.changes[s.changeIndex];
        if(!s || !current){
            return;
        }
        const step=current.step;
        const blockNumber=(step.op.blockIndex??0)+1;
        const change=current.range?`Change ${s.changeIndex+1}/${s.changes.length}`:'No visible change';
        const error=s.preview?.success===false?s.preview.error:undefined;
        const errorText=error?` · $(error) fails${error.blockIndex===undefined?'':` at #${error.blockIndex+1}`}`:'';
        this.statusBar.text=`$(diff) File ${s.pageIndex+1}/${s.pageKeys.length} · Block ${s.steps.indexOf(step)+1}/${s.steps.length} ${getStatusIcon(step.status)} · ${change}${errorText}`;
        this.statusBar.tooltip=`${step.op.path}${error?`\nTransaction fails: ${error.message}`:''}\nClick to ${step.status==='accepted'?'reject':'accept'} block #${blockNumber}`;
        this.statusBar.command='convo.code-block-review-toggle-accept';
        this.statusBar.show();
    }

    private getPreviewEditors():TextEditor[]
    {
        const key=this.session?.previewUri?.toString();
        return key?window.visibleTextEditors.filter(e=>e.document.uri.toString()===key):[];
    }
}

/**
 * Returns a copy of the transaction without rejected operations
 */
const getActiveTransaction=(s:ReviewSession):ConvoEditorTransaction=>{
    const rejected=new Set(s.steps.filter(st=>st.status==='rejected').map(st=>st.op.id));
    const tx:ConvoEditorTransaction={
        ...s.transaction,
        status:'ready',
        files:[],
        operations:s.transaction.operations.filter(o=>!rejected.has(o.id)),
    };
    delete tx.error;
    return tx;
}

/**
 * Builds the page of a file using the preview of the transaction. Operations without ranges in
 * the preview, such as rejected operations, produce a single change at the top of the file.
 */
const buildFilePageAsync=async (key:string,steps:ReviewStep[],preview:ConvoEditorPreviewResult|undefined):Promise<ReviewPage>=>{
    const ids=new Set(steps.map(st=>st.op.id));
    const file=(
        preview?.files.find(f=>f.ranges.some(r=>ids.has(r.operationId)))??
        preview?.files.find(f=>f.path===key || f.sourcePath===key)
    );
    const basePath=file?.sourcePath??key;
    const base=await readFileContentAsync(basePath);
    const content=file?(file.content??''):(base??'');
    const changes=steps.flatMap<ReviewChange>(st=>{
        const ranges=file?.ranges.filter(r=>r.operationId===st.op.id)??[];
        return ranges.length?ranges.map(r=>({step:st,range:{start:r.start,end:r.end}})):[{step:st}];
    });
    return {
        content,
        changes:sortChanges(changes,steps),
        baseUri:base===undefined?Uri.parse(`untitled:${key}`):Uri.file(basePath),
    };
}

/**
 * Builds a page listing each file operation followed by the paths it applies to
 */
const buildOpsPage=(steps:ReviewStep[]):ReviewPage=>{
    let content='';
    const changes:ReviewChange[]=[];
    for(const step of steps){
        const start=content.length;
        content+=`${getOperationText(step.op)}\n`;
        changes.push({step,range:{start,end:content.length}});
        content+='\n';
    }
    return {content,changes};
}

const getOperationText=(op:ConvoEditorOperation):string=>{
    const rel=(p:string)=>workspace.asRelativePath(p,false);
    if(op.type==='rename'){
        return `rename\n    ${rel(op.path)} → ${rel(op.destPath??'')}`;
    }
    const paths=op.matchedPaths?.length?op.matchedPaths:[op.path];
    return [`${op.type}${op.mode?` ${op.mode}`:''} ${rel(op.path)}`,...paths.map(p=>`    ${rel(p)}`)].join('\n');
}

const sortChanges=(changes:ReviewChange[],steps:ReviewStep[]):ReviewChange[]=>{
    return changes.sort((a,b)=>(a.range?.start??-1)-(b.range?.start??-1) || steps.indexOf(a.step)-steps.indexOf(b.step));
}

const getStepPageKey=(step:ReviewStep):string=>isContentOperation(step.op)?step.op.path:fileOpsPageKey;

const getPageSteps=(steps:ReviewStep[],pageKey:string):ReviewStep[]=>steps.filter(st=>getStepPageKey(st)===pageKey);

const getStatusIcon=(status:ReviewStatus):string=>(
    status==='accepted'?
        '✓'
    :status==='rejected'?
        '✗'
    :
        '○'
);

const getLabelText=(change:ReviewChange,isCurrent:boolean,preview:ConvoEditorPreviewResult|undefined):string=>{
    const {op,status}=change.step;
    const kind=op.type==='write'?'full file':op.type;
    const note=(
        preview?.error?.operationId===op.id?
            ' · ✗ transaction fails here'
        :change.range?
            ''
        :status==='rejected'?
            ' · not applied'
        :
            ' · no visible change'
    );
    return `${isCurrent?'▶ ':''}block #${(op.blockIndex??0)+1} · ${kind} · ${getStatusIcon(status)} ${status}${note}`;
}

/**
 * Turns on `diffEditor.codeLens` in user settings if it is off. Returns the previous user setting
 * value so it can be restored, or undefined if nothing was changed.
 */
const enableDiffCodeLensAsync=async ():Promise<DiffCodeLensRestore|undefined>=>{
    const config=workspace.getConfiguration('diffEditor');
    if(config.get<boolean>('codeLens')){
        return undefined;
    }
    const value=config.inspect<boolean>('codeLens')?.globalValue;
    await config.update('codeLens',true,ConfigurationTarget.Global);
    return {value};
}

const restoreDiffCodeLensAsync=async (restore:DiffCodeLensRestore|undefined):Promise<void>=>{
    if(restore){
        await workspace.getConfiguration('diffEditor').update('codeLens',restore.value,ConfigurationTarget.Global);
    }
}

/**
 * Returns a whole line range covering the given content range. A range ending at the start of a
 * line does not include that line.
 */
const getLineRange=(doc:TextDocument,r:BlockRange):Range=>{
    const start=doc.positionAt(r.start);
    const end=doc.positionAt(r.end);
    const endLine=(end.character===0 && end.line>start.line)?end.line-1:end.line;
    return new Range(start.line,0,endLine,0);
}

/**
 * Returns diff tabs modifying the given uri and text tabs showing the given uri
 */
const getPreviewTabs=(uri:Uri):Tab[]=>{
    const key=uri.toString();
    return window.tabGroups.all.flatMap(g=>g.tabs).filter(t=>(
        (t.input instanceof TabInputTextDiff && t.input.modified.toString()===key) ||
        (t.input instanceof TabInputText && t.input.uri.toString()===key)
    ));
}

const closePreviewTabsAsync=async (uri:Uri):Promise<void>=>{
    const tabs=getPreviewTabs(uri);
    if(tabs.length){
        await window.tabGroups.close(tabs);
    }
}

/**
 * Waits for the preview document to contain the given content so decorations and code lenses line up
 */
const waitForContentAsync=async (uri:Uri,content:string):Promise<void>=>{
    const key=uri.toString();
    for(let i=0;i<40;i++){
        if(workspace.textDocuments.find(d=>d.uri.toString()===key)?.getText()===content){
            return;
        }
        await new Promise(r=>setTimeout(r,25));
    }
}
