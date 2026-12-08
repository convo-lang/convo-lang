import { ConvoCodeBlock, ConvoEditorFlushGroup, ConvoEditorOperation, ConvoEditorTransaction, convoTags, getConvoEditorFlushGroups } from '@convo-lang/convo-lang';
import { DisposeContainer } from '@iyio/common';
import * as path from 'path';
import * as vscode from 'vscode';
import { commands, ExtensionContext, TreeItem, TreeItemCollapsibleState, Uri, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { codeBlockAppliedChangeEmitter, getCodeBlockAppliedStatus } from './code-block-applied.js';
import { getFileBlockArgs, getOutputTags, getParsedOutputTagGroups, HasArgs, MessageTagGroup, OutputTagCodeLensArgs, OutputTagInfo, ParsedOutputTagInfo } from './code-block-lib.js';
import { buildCodeBlockTree, CodeBlockTreeFolder, codeBlockTreeModeChangeEmitter, getCodeBlockTreeFolderTags, isCodeBlockTreeMode } from './code-block-tree.js';
import { applyAllInFileAsync, applyTransactionByKeyAsync, editorTransactionChangeEmitter, getDocumentEditorSteps, getOperationLabel, getTransactionFailure, isContentOperation, isTransactionApplied, setClipboardUsingOutputTagAsync, showOutputDiffAsync } from './editor-transaction.js';
import { getFileOpLabel } from './file-op-lib.js';
import { projectConfigChangeEmitter } from './project-config.js';
import { timeSince, timeSinceNext } from './util.js';

const pinnedDocsStateKey='convo.codeBlocks.pinnedDocs';
const selectedDocStateKey='convo.codeBlocks.selectedDoc';

/**
 * Registers the Messages (`convoCodeBlocks`) and Transactions (`convoTransactions`) views. The
 * Messages view lists the messages of convo documents along with their code blocks. The
 * Transactions view lists the editor transactions and scripts of the document selected in the
 * Messages view in the order they are applied.
 */
export const registerConvoCodeBlockView=(context:ExtensionContext,ext:ConvoExt)=>{

    const provider=new ConvoMessagesTreeProvider(context,ext);
    const tree=window.createTreeView('convoCodeBlocks',{
        treeDataProvider:provider,
    });

    const txProvider=new ConvoTransactionsTreeProvider(()=>provider.getTransactionsDocumentAsync());
    const txTree=window.createTreeView('convoTransactions',{
        treeDataProvider:txProvider,
    });
    txProvider.view=txTree;

    context.subscriptions.push(tree,provider,txTree,txProvider);

    context.subscriptions.push(provider.onDidRefresh(()=>{
        txProvider.refresh();
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-open-message',async (uri:Uri,charIndex:number,block?:OutputTagCodeLensArgs|HasArgs)=>{
        const doc=await workspace.openTextDocument(uri);
        let range:vscode.Range;
        if(block){
            const args=getFileBlockArgs(block);
            const tag=await getTagFromArgsAsync(args);
            if(!tag){
                return;
            }
            const pos=doc.positionAt(tag.codeBlock.startIndex);
            range=new vscode.Range(pos,pos);
        }else{
            const txt=doc.getText();
            if(txt[charIndex]!=='>'){
                const reg=/((\n|^)[ \t]*)>/g;
                reg.lastIndex=charIndex;
                const match=reg.exec(txt);
                if(match){
                    charIndex=match.index+(match[1]?.length??0);
                }
            }
            const pos=doc.positionAt(charIndex);
            range=new vscode.Range(pos,pos);
        }
        await window.showTextDocument(doc,{preview:false,preserveFocus:false,selection:range});
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-blocks-refresh',async ()=>{
        provider.refresh();
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-view-pin',async (item?:ConvoCodeBlockDocItem)=>{
        await provider.pinDocumentAsync(item?.doc.uri.fsPath);
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-view-unpin',async (item?:ConvoCodeBlockDocItem)=>{
        await provider.unpinDocumentAsync(item?.doc.uri.fsPath);
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-view-switch',async (item?:ConvoCodeBlockDocItem)=>{
        if(item){
            await provider.switchToDocumentAsync(item.doc.uri.fsPath,true);
        }else{
            await provider.pickAndSwitchDocumentAsync();
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-panel-tag-open',async (args?:OutputTagCodeLensArgs|HasArgs)=>{
        if(args){
            await provider.openOutputTagAsync(getFileBlockArgs(args));
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-panel-tag-diff',async (args?:OutputTagCodeLensArgs|HasArgs)=>{
        if(args){
            await provider.diffOutputTagAsync(getFileBlockArgs(args));
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.code-block-panel-tag-copy',async (args?:OutputTagCodeLensArgs|HasArgs)=>{
        if(args){
            await setClipboardUsingOutputTagAsync(getFileBlockArgs(args));
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.transaction-apply',async (item?:TxTransactionItem)=>{
        if(item instanceof TxTransactionItem){
            await applyTransactionByKeyAsync(item.documentUri,item.transaction.key);
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.apply-all-in-file',async (uri?:unknown)=>{
        if(uri instanceof Uri){
            await applyAllInFileAsync(uri);
            return;
        }
        const active=window.activeTextEditor?.document;
        if(active?.languageId==='source.convo'){
            await applyAllInFileAsync(active.uri);
            return;
        }
        const doc=await provider.getTransactionsDocumentAsync();
        await applyAllInFileAsync(doc?.uri);
    }));

    context.subscriptions.push(window.onDidChangeActiveTextEditor((editor)=>{
        void provider.handleActiveEditorChangedAsync(editor);
    }));

    context.subscriptions.push(workspace.onDidChangeTextDocument((e)=>{
        provider.handleDocumentChanged(e.document);
    }));

    context.subscriptions.push(workspace.onDidSaveTextDocument((document)=>{
        provider.handleDocumentChanged(document);
    }));

    context.subscriptions.push(codeBlockAppliedChangeEmitter.event(()=>{
        provider.refresh();
    }));

    context.subscriptions.push(editorTransactionChangeEmitter.event(()=>{
        provider.refresh();
    }));

    context.subscriptions.push(codeBlockTreeModeChangeEmitter.event(()=>{
        provider.refresh();
    }));

    context.subscriptions.push(projectConfigChangeEmitter.event(()=>{
        provider.refresh();
    }));

    void provider.initializeAsync();
}

class ConvoMessagesTreeProvider implements vscode.TreeDataProvider<ConvoCodeBlockTreeItem>, vscode.FileDecorationProvider, vscode.Disposable
{
    public readonly onDidChangeTreeDataEmitter=new vscode.EventEmitter<ConvoCodeBlockTreeItem|undefined|void>();
    public readonly onDidChangeTreeData=this.onDidChangeTreeDataEmitter.event;

    private readonly onDidChangeFileDecorationsEmitter=new vscode.EventEmitter<Uri|Uri[]|undefined>();
    public readonly onDidChangeFileDecorations=this.onDidChangeFileDecorationsEmitter.event;

    private readonly refreshEmitter=new vscode.EventEmitter<void>();
    /**
     * Fires each time the view is refreshed. Used to refresh the Transactions view.
     */
    public readonly onDidRefresh=this.refreshEmitter.event;

    private pinnedPaths:string[]=[];
    private selectedPath:string|undefined;
    private lastActiveConvoPath:string|undefined;

    public constructor(
        private readonly context:ExtensionContext,
        private readonly ext:ConvoExt,
    ){
    }

    public dispose():void
    {
        this.clearRefreshQueue();
        this.disposeContainer.dispose();
        this.onDidChangeTreeDataEmitter.dispose();
        this.onDidChangeFileDecorationsEmitter.dispose();
        this.refreshEmitter.dispose();
    }

    public async initializeAsync():Promise<void>
    {
        const savedPinned=this.context.workspaceState.get<string[]>(pinnedDocsStateKey);
        this.pinnedPaths=(savedPinned ?? []).map(p=>path.normalize(p));

        const savedSelected=this.context.workspaceState.get<string>(selectedDocStateKey);
        this.selectedPath=savedSelected?path.normalize(savedSelected):undefined;

        this.context.subscriptions.push(window.registerFileDecorationProvider(this));

        await this.cleanupStateAsync();
        await this.trySelectStartupDocumentAsync();
        this.refresh();
    }

    public disposeContainer=new DisposeContainer();

    private clearDisposeContainer()
    {
        const c=this.disposeContainer;
        this.disposeContainer=new DisposeContainer();
        c.dispose();
    }

    private refreshQueueIv?:any;
    public queueRefresh(){
        this.clearRefreshQueue();
        this.refreshQueueIv=setTimeout(()=>{
            this.refresh();
        },4000);
    }

    private clearRefreshQueue()
    {
        clearTimeout(this.refreshQueueIv);
    }

    public refresh():void
    {
        clearTimeout(this.refreshQueueIv);
        this.onDidChangeTreeDataEmitter.fire();
        this.onDidChangeFileDecorationsEmitter.fire(undefined);
        this.refreshEmitter.fire();
    }

    public getTreeItem(element:ConvoCodeBlockTreeItem):TreeItem
    {
        return element;
    }

    /**
     * Returns the document displayed in the Transactions view. The selected document is used,
     * falling back to the last active convo document.
     */
    public async getTransactionsDocumentAsync():Promise<vscode.TextDocument|undefined>
    {
        return (
            (await this.getDocumentByPathAsync(this.selectedPath))??
            (await this.getDocumentByPathAsync(this.lastActiveConvoPath))
        );
    }

    public provideFileDecoration(uri:Uri):vscode.ProviderResult<vscode.FileDecoration>
    {
        switch(uri.scheme){

            case 'convo-code-message-group':{
                let data:MessageGroupUriData;
                try{
                    data=JSON.parse(decodeURIComponent(uri.path.startsWith('/')?uri.path.substring(1):uri.path));
                }catch{
                    return undefined;
                }

                const color=new vscode.ThemeColor(data.isLast?'notificationsInfoIcon.foreground':'disabledForeground');
                if(!data.tagCount){
                    return {color,propagate:false};
                }
                return {
                    badge:String(Math.max(0,Math.min(99,data.tagCount))),
                    tooltip:`${data.tagCount} code block${data.tagCount===1?'':'s'}`,
                    color,
                    propagate:false,
                };
            }

            case 'convo-code-block-applied':
                return {
                    color:new vscode.ThemeColor('disabledForeground'),
                    propagate:false,
                };

            case 'convo-editor-tx':
                switch(uri.authority){
                    case 'failed':
                        return {color:new vscode.ThemeColor('errorForeground'),propagate:false};
                    case 'applied':
                    case 'aborted':
                    case 'open':
                        return {color:new vscode.ThemeColor('disabledForeground'),propagate:false};
                    default:
                        return undefined;
                }

            default:
                return undefined;
        }
    }

    public async getChildren(element?:ConvoCodeBlockTreeItem):Promise<ConvoCodeBlockTreeItem[]>
    {
        if(element){
            return element.getChildren?.() ?? [];
        }

        this.clearDisposeContainer();
        this.clearRefreshQueue();
        const docs=await this.getVisibleDocumentsAsync();
        return docs.map(doc=>new ConvoCodeBlockDocItem(
            this,
            doc,
            this.isPinned(doc.uri.fsPath),
            this.isSelected(doc.uri.fsPath),
            this.isActive(doc.uri.fsPath),
        ));
    }

    public async handleActiveEditorChangedAsync(editor:vscode.TextEditor|undefined):Promise<void>
    {
        const document=editor?.document;
        if(document?.languageId==='source.convo' && document.uri.scheme==='file'){
            this.lastActiveConvoPath=path.normalize(document.uri.fsPath);
            if(!this.selectedPath || !this.isPinned(this.selectedPath)){
                await this.selectDocumentAsync(document.uri.fsPath);
                return;
            }
        }

        this.refresh();
    }

    public handleDocumentChanged(document:vscode.TextDocument):void
    {
        if(document.uri.scheme!=='file'){
            return;
        }

        const normalized=path.normalize(document.uri.fsPath);
        if(this.selectedPath===normalized || this.lastActiveConvoPath===normalized || this.pinnedPaths.includes(normalized)){
            this.queueRefresh();
        }
    }

    public async pinDocumentAsync(fsPath?:string):Promise<void>
    {
        const targetPath=await this.resolveDocumentPathAsync(fsPath);
        if(!targetPath){
            return;
        }

        const normalized=path.normalize(targetPath);
        if(!this.pinnedPaths.includes(normalized)){
            this.pinnedPaths.push(normalized);
            await this.savePinnedPathsAsync();
        }

        await this.selectDocumentAsync(normalized);
    }

    public async unpinDocumentAsync(fsPath?:string):Promise<void>
    {
        const targetPath=await this.resolveDocumentPathAsync(fsPath);
        if(!targetPath){
            return;
        }

        const normalized=path.normalize(targetPath);
        const nextPinned=this.pinnedPaths.filter(p=>p!==normalized);
        if(nextPinned.length===this.pinnedPaths.length){
            return;
        }

        this.pinnedPaths=nextPinned;
        await this.savePinnedPathsAsync();

        if(this.selectedPath===normalized){
            const fallback=this.lastActiveConvoPath && this.lastActiveConvoPath!==normalized?
                this.lastActiveConvoPath
            :undefined;
            await this.selectDocumentAsync(fallback);
        }else{
            this.refresh();
        }
    }

    public async switchToDocumentAsync(fsPath:string|undefined,revealDocument:boolean):Promise<void>
    {
        const normalized=fsPath?path.normalize(fsPath):undefined;
        await this.selectDocumentAsync(normalized);

        if(revealDocument && normalized){
            const doc=await workspace.openTextDocument(Uri.file(normalized));
            await window.showTextDocument(doc,{preview:false,preserveFocus:false});
        }
    }

    public async pickAndSwitchDocumentAsync():Promise<void>
    {
        const docs=await this.getAvailableDocumentsAsync();
        if(!docs.length){
            void window.showInformationMessage('No Convo documents available.');
            return;
        }

        const items=docs.map(doc=>{
            const fsPath=doc.uri.fsPath;
            return {
                label:path.basename(fsPath),
                description:getDocDescription(
                    fsPath,
                    this.isPinned(fsPath),
                    this.isSelected(fsPath),
                    this.isActive(fsPath),
                ),
                detail:fsPath,
                doc,
            };
        });

        const picked=await window.showQuickPick(items,{
            placeHolder:'Select a Convo document for the Messages and Transactions views',
        });

        if(!picked){
            return;
        }

        await this.switchToDocumentAsync(picked.doc.uri.fsPath,true);
    }

    /**
     * Opens the target file of a file block. If the file does not exist yet the output diff of
     * the block is shown instead.
     */
    public async openOutputTagAsync(args:OutputTagCodeLensArgs):Promise<void>
    {
        const tag=await getTagFromArgsAsync(args);
        if(!tag || tag.type!=='file'){
            return;
        }

        try{
            const doc=await workspace.openTextDocument(Uri.file(tag.targetPath));
            await window.showTextDocument(doc,{preview:false});
        }catch{
            await showOutputDiffAsync(tag);
        }
    }

    public async diffOutputTagAsync(args?:OutputTagCodeLensArgs):Promise<void>
    {
        if(!args){
            return;
        }
        const tag=await getTagFromArgsAsync(args);
        if(!tag || tag.type!=='file'){
            return;
        }

        await showOutputDiffAsync(tag);
    }

    private async cleanupStateAsync():Promise<void>
    {
        const kept:string[]=[];
        for(const p of this.pinnedPaths){
            if(await this.fileExistsAsync(p)){
                kept.push(p);
            }
        }
        this.pinnedPaths=kept;
        await this.savePinnedPathsAsync();

        if(this.selectedPath && !await this.fileExistsAsync(this.selectedPath)){
            this.selectedPath=undefined;
            await this.context.workspaceState.update(selectedDocStateKey,undefined);
        }
    }

    private async trySelectStartupDocumentAsync():Promise<void>
    {
        const active=window.activeTextEditor?.document;
        if(active?.languageId==='source.convo' && active.uri.scheme==='file'){
            this.lastActiveConvoPath=path.normalize(active.uri.fsPath);
            if(!this.selectedPath){
                await this.selectDocumentAsync(active.uri.fsPath);
                return;
            }
        }

        if(this.selectedPath){
            return;
        }

        const openConvo=workspace.textDocuments.find(d=>d.languageId==='source.convo' && d.uri.scheme==='file');
        if(openConvo){
            this.lastActiveConvoPath=path.normalize(openConvo.uri.fsPath);
            await this.selectDocumentAsync(openConvo.uri.fsPath);
            return;
        }

        if(this.pinnedPaths[0]){
            await this.selectDocumentAsync(this.pinnedPaths[0]);
        }
    }

    private async getVisibleDocumentsAsync():Promise<vscode.TextDocument[]>
    {
        const result:vscode.TextDocument[]=[];
        const added=new Set<string>();
        const add=(doc:vscode.TextDocument|undefined)=>{
            if(!doc){
                return;
            }
            const normalized=path.normalize(doc.uri.fsPath);
            if(!added.has(normalized)){
                result.push(doc);
                added.add(normalized);
            }
        }

        add(await this.getDocumentByPathAsync(this.lastActiveConvoPath));
        for(const pinnedPath of this.pinnedPaths){
            add(await this.getDocumentByPathAsync(pinnedPath));
        }
        add(await this.getDocumentByPathAsync(this.selectedPath));

        return result;
    }

    private async getAvailableDocumentsAsync():Promise<vscode.TextDocument[]>
    {
        const docs:vscode.TextDocument[]=[];
        const added=new Set<string>();
        const add=(doc:vscode.TextDocument|undefined)=>{
            if(!doc || doc.languageId!=='source.convo' || doc.uri.scheme!=='file'){
                return;
            }
            const normalized=path.normalize(doc.uri.fsPath);
            if(!added.has(normalized)){
                docs.push(doc);
                added.add(normalized);
            }
        }

        for(const doc of workspace.textDocuments){
            add(doc);
        }
        for(const fsPath of this.pinnedPaths){
            add(await this.getDocumentByPathAsync(fsPath));
        }

        docs.sort((a,b)=>a.uri.fsPath.localeCompare(b.uri.fsPath));
        return docs;
    }

    private async getDocumentByPathAsync(fsPath:string|undefined):Promise<vscode.TextDocument|undefined>
    {
        if(!fsPath){
            return undefined;
        }

        const normalized=path.normalize(fsPath);
        const openDoc=workspace.textDocuments.find(d=>d.uri.scheme==='file' && path.normalize(d.uri.fsPath)===normalized);
        if(openDoc){
            return openDoc.languageId==='source.convo'?openDoc:undefined;
        }

        try{
            const doc=await workspace.openTextDocument(Uri.file(normalized));
            return doc.languageId==='source.convo'?doc:undefined;
        }catch{
            return undefined;
        }
    }

    private async resolveDocumentPathAsync(fsPath?:string):Promise<string|undefined>
    {
        if(fsPath){
            return fsPath;
        }

        const active=window.activeTextEditor?.document;
        if(active?.languageId==='source.convo' && active.uri.scheme==='file'){
            return active.uri.fsPath;
        }

        return this.selectedPath??this.lastActiveConvoPath;
    }

    private async selectDocumentAsync(fsPath:string|undefined):Promise<void>
    {
        const normalized=fsPath?path.normalize(fsPath):undefined;
        this.selectedPath=normalized;
        await this.context.workspaceState.update(selectedDocStateKey,normalized);
        this.refresh();
    }

    private isPinned(fsPath:string):boolean
    {
        return this.pinnedPaths.includes(path.normalize(fsPath));
    }

    private isSelected(fsPath:string):boolean
    {
        return this.selectedPath===path.normalize(fsPath);
    }

    private isActive(fsPath:string):boolean
    {
        return this.lastActiveConvoPath===path.normalize(fsPath);
    }

    private async savePinnedPathsAsync():Promise<void>
    {
        await this.context.workspaceState.update(pinnedDocsStateKey,this.pinnedPaths);
    }

    private async fileExistsAsync(fsPath:string):Promise<boolean>
    {
        try{
            await workspace.fs.stat(Uri.file(fsPath));
            return true;
        }catch{
            return false;
        }
    }
}

abstract class ConvoCodeBlockTreeItem extends TreeItem
{
    public readonly provider:ConvoMessagesTreeProvider;
    public constructor(provider:ConvoMessagesTreeProvider,label: string | vscode.TreeItemLabel|vscode.Uri, collapsibleState?: TreeItemCollapsibleState){
        super(label as any,collapsibleState);
        this.provider=provider;
    }
    public getChildren?():Promise<ConvoCodeBlockTreeItem[]>;
}

class ConvoCodeBlockDocItem extends ConvoCodeBlockTreeItem
{
    public constructor(
        provider:ConvoMessagesTreeProvider,
        public readonly doc:vscode.TextDocument,
        isPinned:boolean,
        isSelected:boolean,
        isActive:boolean,
    ){
        super(provider,path.basename(doc.uri.fsPath),TreeItemCollapsibleState.Expanded);
        this.description=getDocDescription(doc.uri.fsPath,isPinned,isSelected,isActive);
        this.tooltip=doc.uri.fsPath;
        this.contextValue=isPinned?'code-block-doc-pinned':'code-block-doc';
        this.iconPath=new vscode.ThemeIcon(
            isPinned?
                'pinned'
            :isActive?
                'file'
            :
                'symbol-file',
        );
        this.command={
            title:'Switch Code Block View',
            command:'convo.code-block-view-switch',
            arguments:[this],
        };
    }

    public override async getChildren():Promise<ConvoCodeBlockTreeItem[]>
    {
        const items:ConvoCodeBlockTreeItem[]=[];
        const treeMode=isCodeBlockTreeMode();

        for(const group of getParsedOutputTagGroups(this.doc,true)){
            items.push(new ConvoCodeMessageItem(this.provider,group,treeMode));
            if(!treeMode){
                for(const tag of group.tags){
                    if(tag.type!=='tx'){
                        items.push(new ConvoCodeBlockItem(this.provider,group,tag,false));
                    }
                }
            }
        }
        items.push(new ConvoGoToEndItem(this.provider,this.doc.uri));
        return items;
    }
}

class ConvoGoToEndItem extends ConvoCodeBlockTreeItem
{
    public constructor(
        provider:ConvoMessagesTreeProvider,
        documentUri:Uri,
    ){
        super(provider,'Go to end',TreeItemCollapsibleState.None);
        this.iconPath=new vscode.ThemeIcon('arrow-down');
        this.tooltip='Go to end of document';
        this.command={
            title:'Go to End',
            command:'convo.code-block-go-to-end',
            arguments:[documentUri],
        };
    }
}

class ConvoCodeMessageItem extends ConvoCodeBlockTreeItem
{

    public constructor(
        provider:ConvoMessagesTreeProvider,
        public readonly group:MessageTagGroup,
        private readonly treeMode:boolean,
    ){
        const blockCount=getVisibleTags(group).length;
        super(provider,getGroupLabel(group),(treeMode && blockCount)?TreeItemCollapsibleState.Expanded:TreeItemCollapsibleState.None);
        this.description=blockCount?`${blockCount} block${blockCount===1?'':'s'}`:'';
        this.contextValue='code-block-message';
        this.iconPath=new vscode.ThemeIcon(group.message.role==='user'?'account':'comment-discussion');
        this.resourceUri=Uri.parse(`convo-code-message-group://${group.messageIndex}/${encodeURIComponent(getGroupResourceKey(group,blockCount))}`);
        if(treeMode){
            this.id=`tree:${group.messageUri.toString()}:${group.messageIndex}`;
        }

        this.command={
            title:'Goto Message',
            command:'convo.code-block-open-message',
            arguments:[group.messageUri,group.message.s??1],
        };

        const time=group.message.tags?.find(t=>t.name===convoTags.time)?.value
        if(time){
            let first=true;
            let iv:any;
            let active=true;
            const update=()=>{
                if(!active){
                    return;
                }
                const since=timeSinceNext(time);
                if(first){
                    first=false;
                }else{
                    this.label=getGroupLabel(group);
                    this.provider.onDidChangeTreeDataEmitter.fire(this);
                }
                if(since.nextInterval!==undefined){
                    iv=setTimeout(update,since.nextInterval);
                }
            }
            update();
            this.provider.disposeContainer.addCb(()=>{
                active=false;
                clearTimeout(iv);
            })
        }
    }

    public override async getChildren():Promise<ConvoCodeBlockTreeItem[]>
    {
        return this.treeMode?getFolderChildItems(this.provider,this.group,buildCodeBlockTree(getVisibleTags(this.group),getItemLabel)):[];
    }
}

class ConvoCodeFolderItem extends ConvoCodeBlockTreeItem
{
    public constructor(
        provider:ConvoMessagesTreeProvider,
        public readonly group:MessageTagGroup,
        public readonly folder:CodeBlockTreeFolder,
    ){
        super(provider,folder.name,TreeItemCollapsibleState.Expanded);
        const count=getCodeBlockTreeFolderTags(folder).length;
        this.id=`tree:${group.messageUri.toString()}:${group.messageIndex}:${folder.path}`;
        this.description=`${count} block${count===1?'':'s'}`;
        this.tooltip=folder.path;
        this.contextValue='code-block-folder';
        this.iconPath=new vscode.ThemeIcon('folder');
    }

    public override async getChildren():Promise<ConvoCodeBlockTreeItem[]>
    {
        return getFolderChildItems(this.provider,this.group,this.folder);
    }
}


class ConvoCodeBlockItem extends ConvoCodeBlockTreeItem
{

    public args?:OutputTagCodeLensArgs;

    public constructor(
        provider:ConvoMessagesTreeProvider,
        public readonly group:MessageTagGroup,
        public readonly tag:ParsedOutputTagInfo,
        treeMode:boolean,
    ){
        super(provider,getItemLabel(tag),TreeItemCollapsibleState.None);

        const status=getCodeBlockAppliedStatus(tag);
        this.description=`${getItemDescription(tag,treeMode)}${status?` • ${status}`:''} (${tag.index+1})`;
        if(status){
            this.resourceUri=Uri.parse(`convo-code-block-applied://${tag.codeBlock.messageIndex}-${tag.index}/${encodeURIComponent(tag.documentUri.toString())}`);
        }
        this.tooltip=getItemTooltip(tag);
        this.contextValue=getBlockContextValue(tag);
        this.iconPath=new vscode.ThemeIcon(getBlockIcon(tag.codeBlock,tag.type));

        this.args=toArgs(tag);

        this.command={
            title:'Open Block',
            command:'convo.code-block-open-message',
            arguments:[group.messageUri,group.message.s??1,this],
        };
    }
}

/**
 * Returns the child folder items followed by the block items of the given folder
 */
const getFolderChildItems=(provider:ConvoMessagesTreeProvider,group:MessageTagGroup,folder:CodeBlockTreeFolder):ConvoCodeBlockTreeItem[]=>[
    ...folder.folders.map(f=>new ConvoCodeFolderItem(provider,group,f)),
    ...folder.tags.map(t=>new ConvoCodeBlockItem(provider,group,t,true)),
];

/**
 * Returns the tags of the group excluding editor transaction tags
 */
const getVisibleTags=(group:MessageTagGroup):ParsedOutputTagInfo[]=>group.tags.filter(t=>t.type!=='tx');


///////////////////////////////////////////////////////////////////////////////
// Transactions view
///////////////////////////////////////////////////////////////////////////////

abstract class TxTreeItem extends TreeItem
{
    public getChildren?():TxTreeItem[];
}

/**
 * Lists the editor transactions and scripts of a convo document in the order they are applied
 */
class ConvoTransactionsTreeProvider implements vscode.TreeDataProvider<TxTreeItem>, vscode.Disposable
{
    private readonly changeEmitter=new vscode.EventEmitter<TxTreeItem|undefined|void>();
    public readonly onDidChangeTreeData=this.changeEmitter.event;

    public view?:vscode.TreeView<TxTreeItem>;

    public constructor(
        private readonly getDocumentAsync:()=>Promise<vscode.TextDocument|undefined>,
    ){
    }

    public dispose():void
    {
        this.changeEmitter.dispose();
    }

    public refresh():void
    {
        this.changeEmitter.fire();
    }

    public getTreeItem(element:TxTreeItem):TreeItem
    {
        return element;
    }

    public async getChildren(element?:TxTreeItem):Promise<TxTreeItem[]>
    {
        if(element){
            return element.getChildren?.()??[];
        }

        const doc=await this.getDocumentAsync();
        this.setViewInfo(doc?path.basename(doc.uri.fsPath):undefined,doc?undefined:'Open a convo file to view its editor transactions');
        if(!doc){
            return [];
        }

        let items:TxTreeItem[];
        try{
            items=getTransactionStepItems(doc);
        }catch(ex){
            console.error('Failed to get editor transactions',ex);
            items=[];
        }
        if(!items.length){
            this.setViewInfo(path.basename(doc.uri.fsPath),'No file blocks, file operations or scripts found');
        }
        return items;
    }

    private setViewInfo(description:string|undefined,message:string|undefined)
    {
        if(this.view){
            this.view.description=description;
            this.view.message=message;
        }
    }
}

const getTransactionStepItems=(doc:vscode.TextDocument):TxTreeItem[]=>{
    const steps=getDocumentEditorSteps(doc);
    const tags=new Map<number,OutputTagInfo>(getOutputTags(doc).map(t=>[t.index,t]));
    let n=0;
    return steps.map(step=>(
        step.type==='script'?
            new TxScriptItem(doc.uri,step.block,tags.get(step.block.index))
        :
            new TxTransactionItem(doc.uri,step.transaction,++n,tags)
    ));
}

type TxState='applied'|'failed'|'ready'|'open'|'aborted'|'committed';

class TxTransactionItem extends TxTreeItem
{
    public readonly state:TxState;

    public constructor(
        public readonly documentUri:Uri,
        public readonly transaction:ConvoEditorTransaction,
        public readonly number:number,
        private readonly tags:Map<number,OutputTagInfo>,
    ){
        const ops=transaction.operations.filter(o=>o.type!=='flush');
        super(`Transaction ${number}`,ops.length?TreeItemCollapsibleState.Expanded:TreeItemCollapsibleState.None);

        const failure=transaction.error?.message??getTransactionFailure(documentUri,transaction);
        const applied=isTransactionApplied(documentUri,transaction);
        this.state=(
            (transaction.status==='failed' || failure)?
                'failed'
            :applied?
                'applied'
            :
                transaction.status
        );

        const statusText=(
            this.state==='failed'?
                `✗ failed: ${failure??'unknown error'}`
            :this.state==='applied'?
                '✓ applied'
            :this.state==='open'?
                '○ open · not committed'
            :this.state==='aborted'?
                '⊘ aborted'
            :
                '○ pending'
        );

        this.id=`tx:${documentUri.toString()}:${transaction.key}`;
        this.description=[
            getMessageRangeText(transaction.messageIndexes),
            `${ops.length} op${ops.length===1?'':'s'}`,
            transaction.manual?'manual':'',
            statusText,
        ].filter(Boolean).join(' · ');
        this.tooltip=[
            `Transaction ${number}${transaction.manual?' (manual)':''}`,
            `Status: ${this.state}`,
            transaction.endReason?`Closed by: ${transaction.endReason}`:'',
            failure?`Error${transaction.error?.blockIndex!==undefined?` at block #${transaction.error.blockIndex+1}`:''}: ${failure}`:'',
        ].filter(Boolean).join('\n');
        this.contextValue=`editor-transaction-${this.state}`;
        this.iconPath=new vscode.ThemeIcon(
            this.state==='failed'?
                'error'
            :this.state==='applied'?
                'pass'
            :this.state==='open'?
                'circle-outline'
            :this.state==='aborted'?
                'circle-slash'
            :
                'git-commit'
        );
        this.resourceUri=Uri.parse(`convo-editor-tx://${this.state}/${encodeURIComponent(this.id)}`);

        const first=transaction.operations.find(o=>o.block) ;
        const tag=first?.block?tags.get(first.block.index):undefined;
        if(tag){
            this.command=createOpenBlockCommand(documentUri,tag);
        }
    }

    public override getChildren():TxTreeItem[]
    {
        if(this.transaction.operations.some(o=>o.type==='flush')){
            return getConvoEditorFlushGroups(this.transaction).map(g=>new TxFlushGroupItem(this.documentUri,g,this.tags));
        }
        return this.transaction.operations.map(o=>new TxOperationItem(this.documentUri,o,o.blockIndex===undefined?undefined:this.tags.get(o.blockIndex)));
    }
}

class TxFlushGroupItem extends TxTreeItem
{
    public constructor(
        private readonly documentUri:Uri,
        private readonly group:ConvoEditorFlushGroup,
        private readonly tags:Map<number,OutputTagInfo>,
    ){
        super(`Flush ${group.index+1}`,TreeItemCollapsibleState.Expanded);
        const count=group.operations.length;
        this.description=`${count} op${count===1?'':'s'}`;
        this.tooltip='Operations applied in memory before the next flush point';
        this.contextValue='editor-transaction-flush-group';
        this.iconPath=new vscode.ThemeIcon('layers');
    }

    public override getChildren():TxTreeItem[]
    {
        return this.group.operations.map(o=>new TxOperationItem(this.documentUri,o,o.blockIndex===undefined?undefined:this.tags.get(o.blockIndex)));
    }
}

class TxOperationItem extends TxTreeItem
{
    public args?:OutputTagCodeLensArgs;

    public constructor(
        documentUri:Uri,
        public readonly operation:ConvoEditorOperation,
        tag:OutputTagInfo|undefined,
    ){
        super(getOperationLabel(operation),TreeItemCollapsibleState.None);

        const block=operation.block;
        const status=block?getCodeBlockAppliedStatus({documentUri,index:block.index,codeBlock:block}):undefined;
        const fr=operation.findReplace;
        this.description=[
            isContentOperation(operation)?workspace.asRelativePath(operation.path):'',
            fr && fr.count!==1?`replace ${fr.count}`:'',
            status??'',
        ].filter(Boolean).join(' • ')+(operation.blockIndex===undefined?'':` (${operation.blockIndex+1})`);
        this.tooltip=[
            getOperationLabel(operation),
            operation.path?`Path: ${operation.path}`:'',
            operation.destPath?`To: ${operation.destPath}`:'',
            operation.blockIndex===undefined?'':`Block: #${operation.blockIndex+1}`,
        ].filter(Boolean).join('\n');
        if(status && block){
            this.resourceUri=Uri.parse(`convo-code-block-applied://${block.messageIndex}-${block.index}/${encodeURIComponent(documentUri.toString())}`);
        }
        this.iconPath=new vscode.ThemeIcon(getOperationIcon(operation));
        if(tag){
            this.args=toArgs(tag);
            this.contextValue=getBlockContextValue(tag);
            this.command=createOpenBlockCommand(documentUri,tag);
        }else{
            this.contextValue='editor-transaction-operation';
        }
    }
}

class TxScriptItem extends TxTreeItem
{
    public args?:OutputTagCodeLensArgs;

    public constructor(
        documentUri:Uri,
        block:ConvoCodeBlock,
        tag:OutputTagInfo|undefined,
    ){
        super(block.attributes['script-name']||'script',TreeItemCollapsibleState.None);
        const status=getCodeBlockAppliedStatus({documentUri,index:block.index,codeBlock:block});
        this.description=`${block.lang||'script'}${status?` • ${status}`:''} (${block.index+1})`;
        this.tooltip='Scripts commit the transaction before them when applied';
        this.iconPath=new vscode.ThemeIcon('terminal');
        if(status){
            this.resourceUri=Uri.parse(`convo-code-block-applied://${block.messageIndex}-${block.index}/${encodeURIComponent(documentUri.toString())}`);
        }
        if(tag){
            this.args=toArgs(tag);
            this.contextValue=getBlockContextValue(tag);
            this.command=createOpenBlockCommand(documentUri,tag);
        }
    }
}

const createOpenBlockCommand=(documentUri:Uri,tag:OutputTagInfo):vscode.Command=>({
    title:'Open Block',
    command:'convo.code-block-open-message',
    arguments:[documentUri,tag.codeBlock.startIndex,{args:toArgs(tag)} satisfies HasArgs],
});

const getMessageRangeText=(indexes:number[]):string=>{
    if(!indexes.length){
        return '';
    }
    const min=Math.min(...indexes)+1;
    const max=Math.max(...indexes)+1;
    return min===max?`message ${min}`:`messages ${min}-${max}`;
}

const getOperationIcon=(op:ConvoEditorOperation):string=>{
    switch(op.type){
        case 'append':
        case 'prepend':
            return 'diff-added';
        case 'find-replace':
            return 'replace';
        case 'rename':
            return 'edit';
        case 'delete':
            return 'trash';
        case 'setMode':
            return 'lock';
        case 'flush':
            return 'layers';
        default:
            return 'file-code';
    }
}


///////////////////////////////////////////////////////////////////////////////
// Shared helpers
///////////////////////////////////////////////////////////////////////////////

const toArgs=(tag:OutputTagInfo):OutputTagCodeLensArgs=>({
    targetPath:tag.targetPath,
    index:tag.index,
    cwd:tag.cwd,
    documentUri:tag.documentUri,
    codeBlock:tag.codeBlock,
});

const getBlockContextValue=(tag:OutputTagInfo):string=>`code-block-${tag.type}/${tag.codeBlock.fileOp || tag.codeBlock.lang || 'text'}`;

const getBlockIcon=(block:ConvoCodeBlock,type:OutputTagInfo['type']):string=>(
    type==='shell'?
        'terminal'
    :block.fileOp==='delete'?
        'trash'
    :block.fileOp==='rename'?
        'edit'
    :block.fileOp==='setMode'?
        'lock'
    :
        'file-code'
);

const getGroupLabel=(group:MessageTagGroup):string=>{
    const role=group.message.role ?? 'message';
    const time=group.message.tags?.find(t=>t.name===convoTags.time);
    return `> ${role}${time?.value?` ${timeSince(time.value)}`:''}`;
}

const getGroupResourceKey=(group:MessageTagGroup,tagCount:number):string=>{
    return JSON.stringify({
        role:group.message.role ?? 'message',
        tagCount,
        messageIndex:group.messageIndex,
        isLast:group.isLast,
    } satisfies MessageGroupUriData);
}

interface MessageGroupUriData
{
    role:string;
    tagCount:number;
    messageIndex:number;
    isLast:boolean;
}

const getItemLabel=(tag:ParsedOutputTagInfo):string=>{
    if(tag.type==='shell'){
        return tag.codeBlock.attributes['script-name'] || 'script';
    }

    if(tag.type==='op'){
        return `${tag.codeBlock.fileOp} ${path.basename(tag.targetPath)}`;
    }

    if(tag.type==='file'){
        return path.basename(tag.targetPath) || tag.targetPath;
    }

    return tag.codeBlock.tagName;
}

/**
 * Returns the description of a block. In tree mode the path of file blocks is omitted since it
 * is shown by the folders of the tree.
 */
const getItemDescription=(tag:ParsedOutputTagInfo,treeMode:boolean):string=>{
    const lang=tag.codeBlock.lang || 'text';
    return tag.type==='file'?
        (treeMode?lang:`${lang} • ${workspace.asRelativePath(tag.targetPath)}`)
    :tag.type==='op'?
        getFileOpLabel(tag.codeBlock)
    :
        lang;
}

const getItemTooltip=(tag:ParsedOutputTagInfo):string=>{
    const lines=[
        `<${tag.codeBlock.tagName}>`,
        `Index: ${tag.index+1}`,
        tag.type==='file'?`Path: ${tag.targetPath}`:undefined,
        tag.type==='shell'?`Script: ${tag.targetPath}`:undefined,
        tag.type==='op'?`Op: ${getFileOpLabel(tag.codeBlock)}`:undefined,
        tag.cwd?`CWD: ${tag.cwd}`:undefined,
        `Lang: ${tag.codeBlock.lang || 'text'}`,
    ].filter(Boolean);

    return lines.join('\n');
}

const getDocDescription=(fsPath:string,isPinned:boolean,isSelected:boolean,isActive:boolean):string=>{
    const parts:string[]=[];

    if(isSelected){
        parts.push('Selected');
    }
    if(isActive){
        parts.push('Active');
    }
    if(isPinned){
        parts.push('Pinned');
    }

    const dir=path.dirname(fsPath);
    if(dir){
        parts.push(dir);
    }

    return parts.join(' • ');
}

/**
 * Use `getTagFromArgsAsync` to get the most up to date version of the given args. This function
 * prevents using old content that has not been updated as the user makes edits.
 */
const getTagFromArgsAsync=async (args:OutputTagCodeLensArgs):Promise<ParsedOutputTagInfo|undefined>=>
{
    const doc=await workspace.openTextDocument(args.documentUri);
    if(!doc){
        return;
    }

    for(const group of getParsedOutputTagGroups(doc)){
        const match=group.tags.find(tag=>tag.index===args.index && tag.targetPath===args.targetPath);
        if(match){
            return match;
        }
    }

    return undefined;
}
