import { getErrorMessage } from '@iyio/common';
import { pathExistsAsync } from '@iyio/node-common';
import * as fs from 'fs/promises';
import * as path from 'path';
import { CodeLens, CodeLensProvider, Disposable, EventEmitter, ExtensionContext, Range, TextDocument, Uri, ViewColumn, WebviewPanel, WorkspaceEdit, commands, languages, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { resolveConvoPath } from './project-config.js';
import { extToMime } from './register-image-paste-handler.js';

const showConfigKey='showImageCodeLens';
const imageReg=/!\[([^\]\r\n]*)\]\(([^)\s]+)(?:[ \t]+"[^"\r\n]*")?\)/g;
const defaultAltText='image';

type ImageSourceType='data'|'remote'|'local';

interface MarkdownImage
{
    /**
     * Index of the `!` starting the image
     */
    start:number;
    /**
     * Index of the first character of the URL
     */
    urlStart:number;
    alt:string;
    url:string;
    type:ImageSourceType;
}

interface ImageInfo
{
    mime:string;
    size?:number;
}

interface LoadedImage
{
    bytes:Buffer;
    mime:string;
}

interface ImageArgs
{
    uri:Uri;
    start:number;
}

const mimeToExt:Record<string,string>={};
for(const [ext,mime] of Object.entries(extToMime)){
    mimeToExt[mime]??=ext;
}

/**
 * Info of remote images keyed by URL. Remote images are only measured after they are previewed or saved.
 */
const remoteInfo=new Map<string,ImageInfo>();
const infoChangeEmitter=new EventEmitter<void>();
let previewPanel:WebviewPanel|undefined;

/**
 * Registers code lenses displayed above markdown images in convo files. Data URL images get
 * Preview, Save and Save As actions, remote images get Preview and Save As and local images get
 * Preview. Each image also gets a lens displaying its MIME type and size. Lenses can be disabled
 * using the `convo.showImageCodeLens` setting.
 */
export const registerImageCodeLens=(context:ExtensionContext,ext:ConvoExt)=>{
    const provider=new ImageCodeLensProvider();
    context.subscriptions.push(
        provider,
        infoChangeEmitter,
        languages.registerCodeLensProvider('source.convo',provider),
        infoChangeEmitter.event(()=>provider.refresh()),
        workspace.onDidChangeConfiguration(e=>{
            if(e.affectsConfiguration(`convo.${showConfigKey}`)){
                provider.refresh();
            }
        }),
        commands.registerCommand('convo.image-preview',(args?:ImageArgs)=>runImageActionAsync(args,previewImageAsync)),
        commands.registerCommand('convo.image-save',(args?:ImageArgs)=>runImageActionAsync(args,saveImageAsync)),
        commands.registerCommand('convo.image-save-as',(args?:ImageArgs)=>runImageActionAsync(args,saveImageAsAsync)),
        {dispose:()=>previewPanel?.dispose()},
    );
}

class ImageCodeLensProvider implements CodeLensProvider, Disposable
{
    private readonly changeEmitter=new EventEmitter<void>();
    public readonly onDidChangeCodeLenses=this.changeEmitter.event;

    public refresh():void
    {
        this.changeEmitter.fire();
    }

    public dispose():void
    {
        this.changeEmitter.dispose();
    }

    public async provideCodeLenses(document:TextDocument):Promise<CodeLens[]>
    {
        if(!workspace.getConfiguration('convo').get<boolean>(showConfigKey,true)){
            return [];
        }

        const lenses:CodeLens[]=[];
        for(const image of getMarkdownImages(document.getText())){
            const pos=document.positionAt(image.start);
            const range=new Range(pos,pos);
            const args:ImageArgs={uri:document.uri,start:image.start};
            const add=(title:string,command:string,tooltip?:string)=>{
                lenses.push(new CodeLens(range,{title,command,tooltip,arguments:command?[args]:undefined}));
            };

            add('Preview','convo.image-preview');
            if(image.type==='data'){
                add('Save','convo.image-save');
            }
            if(image.type!=='local'){
                add('Save As','convo.image-save-as');
            }

            const info=await getImageInfoAsync(document,image);
            add(
                info?formatInfo(info):'image not found',
                '',
                image.type==='remote' && info?.size===undefined?'Size is shown after the image is previewed or saved':info?.mime,
            );
        }
        return lenses;
    }
}

/**
 * Finds the image at the given args in the latest version of the document and runs the action
 */
const runImageActionAsync=async (
    args:ImageArgs|undefined,
    action:(document:TextDocument,image:MarkdownImage)=>Promise<void>
):Promise<void>=>{
    if(!args){
        return;
    }
    try{
        const document=await workspace.openTextDocument(args.uri);
        const image=getMarkdownImages(document.getText()).find(i=>i.start===args.start);
        if(!image){
            void window.showErrorMessage('Unable to find the image. The document may have changed.');
            return;
        }
        await action(document,image);
    }catch(ex){
        void window.showErrorMessage(`Image action failed. ${getErrorMessage(ex)}`);
    }
}

const previewImageAsync=async (document:TextDocument,image:MarkdownImage):Promise<void>=>{
    const loaded=await loadImageAsync(document,image);
    const title=`Image: ${image.alt || defaultAltText}`;
    if(previewPanel){
        previewPanel.title=title;
        previewPanel.reveal(ViewColumn.Beside,true);
    }else{
        previewPanel=window.createWebviewPanel(
            'convoImagePreview',
            title,
            {viewColumn:ViewColumn.Beside,preserveFocus:true},
            {enableScripts:false},
        );
        previewPanel.onDidDispose(()=>{
            previewPanel=undefined;
        });
    }
    previewPanel.webview.html=getPreviewHtml(image,loaded);
}

/**
 * Saves the image next to the convo file using the alt text or a dated name. The markdown is not changed.
 */
const saveImageAsync=async (document:TextDocument,image:MarkdownImage):Promise<void>=>{
    if(!requireFileDocument(document)){
        return;
    }
    const {bytes,mime}=await loadImageAsync(document,image);
    const target=await getDefaultSavePathAsync(path.dirname(document.uri.fsPath),image.alt,getImageExt(mime,image.url));
    await fs.writeFile(target,bytes);
    const action=await window.showInformationMessage(`Saved image to ${path.basename(target)}`,'Open');
    if(action==='Open'){
        await commands.executeCommand('vscode.open',Uri.file(target));
    }
}

/**
 * Saves the image using a save dialog then asks if the URL of the image should be replaced with
 * the relative path of the saved file.
 */
const saveImageAsAsync=async (document:TextDocument,image:MarkdownImage):Promise<void>=>{
    if(!requireFileDocument(document)){
        return;
    }
    const dir=path.dirname(document.uri.fsPath);
    const {bytes,mime}=await loadImageAsync(document,image);
    const defaultPath=await getDefaultSavePathAsync(dir,image.alt,getImageExt(mime,image.url));
    const target=await window.showSaveDialog({defaultUri:Uri.file(defaultPath),saveLabel:'Save Image'});
    if(!target){
        return;
    }
    await workspace.fs.writeFile(target,bytes as Uint8Array);

    const relPath=toRelativeImagePath(dir,target.fsPath);
    const action=await window.showInformationMessage(
        `Saved image to ${path.basename(target.fsPath)}. Replace the image URL with ${relPath}?`,
        'Replace URL',
    );
    if(action==='Replace URL'){
        await replaceImageUrlAsync(document.uri,image,relPath);
    }
}

const replaceImageUrlAsync=async (uri:Uri,image:MarkdownImage,url:string):Promise<void>=>{
    const doc=await workspace.openTextDocument(uri);
    const current=getMarkdownImages(doc.getText()).find(i=>i.start===image.start && i.url===image.url);
    if(!current){
        void window.showErrorMessage('Unable to replace the image URL. The document has changed.');
        return;
    }
    const edit=new WorkspaceEdit();
    edit.replace(uri,new Range(doc.positionAt(current.urlStart),doc.positionAt(current.urlStart+current.url.length)),url);
    if(!await workspace.applyEdit(edit)){
        void window.showErrorMessage('Failed to replace the image URL');
    }
}

const requireFileDocument=(document:TextDocument):boolean=>{
    if(document.uri.scheme==='file' && !document.isUntitled){
        return true;
    }
    void window.showWarningMessage('Save the convo file before saving images');
    return false;
}

/**
 * Returns all markdown images of the given text
 */
const getMarkdownImages=(text:string):MarkdownImage[]=>{
    const images:MarkdownImage[]=[];
    for(const match of text.matchAll(imageReg)){
        const alt=match[1]??'';
        const url=match[2]??'';
        const start=match.index??0;
        images.push({
            start,
            urlStart:start+alt.length+4,
            alt,
            url,
            type:(
                /^data:/i.test(url)?
                    'data'
                :/^https?:\/\//i.test(url)?
                    'remote'
                :
                    'local'
            ),
        });
    }
    return images;
}

const getImageInfoAsync=async (document:TextDocument,image:MarkdownImage):Promise<ImageInfo|undefined>=>{
    switch(image.type){

        case 'data':{
            const {mime,isBase64,data}=parseDataUrl(image.url);
            const size=isBase64?
                Math.floor(data.length*3/4)-(data.endsWith('==')?2:data.endsWith('=')?1:0)
            :
                Buffer.byteLength(safeDecode(data));
            return {mime,size};
        }

        case 'remote':
            return remoteInfo.get(image.url)??{mime:getMimeFromPath(image.url)};

        case 'local':{
            const p=resolveLocalPath(document,image.url);
            if(!p){
                return undefined;
            }
            try{
                const stat=await fs.stat(p);
                return {mime:getMimeFromPath(p),size:stat.size};
            }catch{
                return undefined;
            }
        }
    }
}

const loadImageAsync=async (document:TextDocument,image:MarkdownImage):Promise<LoadedImage>=>{
    switch(image.type){

        case 'data':{
            const {mime,isBase64,data}=parseDataUrl(image.url);
            return {mime,bytes:isBase64?Buffer.from(data,'base64'):Buffer.from(safeDecode(data))};
        }

        case 'remote':{
            const res=await fetch(image.url);
            if(!res.ok){
                throw new Error(`Failed to load ${image.url} - ${res.status} ${res.statusText}`);
            }
            const bytes=Buffer.from(await res.arrayBuffer());
            const mime=res.headers.get('content-type')?.split(';')[0]?.trim() || getMimeFromPath(image.url);
            remoteInfo.set(image.url,{mime,size:bytes.length});
            infoChangeEmitter.fire();
            return {bytes,mime};
        }

        case 'local':{
            const p=resolveLocalPath(document,image.url);
            if(!p){
                throw new Error(`Unable to resolve image path - ${image.url}`);
            }
            return {bytes:await fs.readFile(p),mime:getMimeFromPath(p)};
        }
    }
}

const parseDataUrl=(url:string):{mime:string,isBase64:boolean,data:string}=>{
    const comma=url.indexOf(',');
    const header=comma<0?url.substring(5):url.substring(5,comma);
    return {
        mime:header.split(';')[0] || 'text/plain',
        isBase64:/;base64$/i.test(header),
        data:comma<0?'':url.substring(comma+1),
    };
}

/**
 * Resolves a local image path. `@/` and `@(ALIAS_NAME)/` paths are resolved from the project
 * root and other paths relative to the convo file.
 */
const resolveLocalPath=(document:TextDocument,url:string):string|undefined=>{
    try{
        if(url.startsWith('file://')){
            return Uri.parse(url).fsPath;
        }
        const dir=document.uri.scheme==='file'?path.dirname(document.uri.fsPath):'';
        const p=resolveConvoPath(decodeURI(url),dir,document.uri);
        return path.isAbsolute(p)?p:undefined;
    }catch{
        return undefined;
    }
}

const getPathExt=(p:string):string=>path.extname(p.split(/[?#]/)[0]??'').toLowerCase();

const getMimeFromPath=(p:string):string=>extToMime[getPathExt(p)]??'';

/**
 * Returns the file extension of an image using the extension of its URL or its MIME type
 */
const getImageExt=(mime:string,url:string):string=>{
    const ext=getPathExt(url);
    return extToMime[ext]?ext:(mimeToExt[mime]??'.png');
}

/**
 * Returns a path in the given directory using the alt text as the file name. If the alt text is
 * the default alt text or the file exists a dated name is used, such as `image-2026-11-06-0001.png`.
 */
const getDefaultSavePathAsync=async (dir:string,alt:string,ext:string):Promise<string>=>{
    const name=alt.trim().replace(/[^\w-]/g,'_');
    if(name && alt.trim()!==defaultAltText){
        const p=path.join(dir,`${name}${ext}`);
        if(!await pathExistsAsync(p)){
            return p;
        }
    }

    const d=new Date();
    const date=`${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getDate().toString().padStart(2,'0')}`;
    for(let n=1;;n++){
        const p=path.join(dir,`image-${date}-${n.toString().padStart(4,'0')}${ext}`);
        if(!await pathExistsAsync(p)){
            return p;
        }
    }
}

const toRelativeImagePath=(dir:string,filePath:string):string=>{
    const rel=path.relative(dir,filePath).split(path.sep).join('/').replace(/ /g,'%20');
    return rel.startsWith('.') || path.isAbsolute(rel)?rel:`./${rel}`;
}

const formatInfo=(info:ImageInfo):string=>{
    const type=info.mime.split('/')[1]?.replace(/\+.*/,'') || 'image';
    return info.size===undefined?type:`${type} · ${formatSize(info.size)}`;
}

const formatSize=(size:number):string=>(
    size<1024?
        `${size} B`
    :size<1024*1024?
        `${Math.round(size/1024)} KB`
    :
        `${(size/1024/1024).toFixed(1)} MB`
);

const safeDecode=(value:string):string=>{
    try{
        return decodeURIComponent(value);
    }catch{
        return value;
    }
}

const escapeHtml=(value:string):string=>value
    .replace(/&/g,'&amp;')
    .replace(/"/g,'&quot;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;');

const getPreviewHtml=(image:MarkdownImage,{bytes,mime}:LoadedImage):string=>`<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';">
<style>
body{padding:16px;}
img{max-width:100%;height:auto;}
.info{margin-bottom:12px;}
.meta{opacity:0.7;word-break:break-all;}
</style>
</head>
<body>
<div class="info">
<div><strong>${escapeHtml(image.alt || defaultAltText)}</strong></div>
<div class="meta">${escapeHtml(`${mime || 'unknown type'} · ${formatSize(bytes.length)}`)}</div>
${image.type==='data'?'':`<div class="meta">${escapeHtml(image.url)}</div>`}
</div>
<img src="data:${escapeHtml(mime)};base64,${bytes.toString('base64')}" alt="${escapeHtml(image.alt)}">
</body>
</html>`;
