import { escapeHtml, getFileName } from "@iyio/common";
import { convoImportModifiers, convoRoles, escapeConvo } from "./convo-lib.js";
import { ConvoDataUrlImportHandler } from "./convo-types.js";
import { convoDataUrlImportHandler } from "./convo.deps.js";

/**
 * Reference type used for data url modules that do not have a matching handler
 */
export const convoBinaryReferenceType='binary';

/**
 * Reference type indicating the path references a markdown image by its alt text
 */
export const convoImageReferenceType='img-alt';

/**
 * Maps common binary file extensions to content types. Files with these extensions are imported
 * as data urls unless the `!raw` import modifier is used.
 */
export const convoBinaryFileContentTypes:Record<string,string>={
    png:'image/png',
    jpg:'image/jpeg',
    jpeg:'image/jpeg',
    gif:'image/gif',
    webp:'image/webp',
    bmp:'image/bmp',
    ico:'image/x-icon',
    tif:'image/tiff',
    tiff:'image/tiff',
    avif:'image/avif',
    heic:'image/heic',
    psd:'image/vnd.adobe.photoshop',
    pdf:'application/pdf',
    zip:'application/zip',
    gz:'application/gzip',
    tar:'application/x-tar',
    '7z':'application/x-7z-compressed',
    rar:'application/vnd.rar',
    mp3:'audio/mpeg',
    wav:'audio/wav',
    ogg:'audio/ogg',
    flac:'audio/flac',
    m4a:'audio/mp4',
    aac:'audio/aac',
    mp4:'video/mp4',
    mov:'video/quicktime',
    webm:'video/webm',
    avi:'video/x-msvideo',
    mkv:'video/x-matroska',
    woff:'font/woff',
    woff2:'font/woff2',
    ttf:'font/ttf',
    otf:'font/otf',
    eot:'application/vnd.ms-fontobject',
    doc:'application/msword',
    docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls:'application/vnd.ms-excel',
    xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt:'application/vnd.ms-powerpoint',
    pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    wasm:'application/wasm',
    jar:'application/java-archive',
    class:'application/java-vm',
    exe:'application/vnd.microsoft.portable-executable',
    dll:'application/octet-stream',
    so:'application/octet-stream',
    dylib:'application/octet-stream',
    bin:'application/octet-stream',
    sqlite:'application/vnd.sqlite3',
    db:'application/vnd.sqlite3',
};

/**
 * Returns the content type of a binary file based on its extension or undefined if the file is
 * not a known binary file type.
 */
export const getConvoBinaryFileContentType=(path:string):string|undefined=>{
    const file=path.split(/[?#]/)[0]??'';
    const i=file.lastIndexOf('.');
    if(i===-1 || file.indexOf('/',i)!==-1){
        return undefined;
    }
    return convoBinaryFileContentTypes[file.substring(i+1).toLowerCase()];
}

/**
 * Returns the content type to use when importing a file as a data url. Undefined is returned if
 * the file is not binary or the `!raw` modifier is used.
 */
export const getConvoImportDataUrlContentType=(path:string,modifiers:string[]):string|undefined=>(
    modifiers.includes(convoImportModifiers.raw)?undefined:getConvoBinaryFileContentType(path)
);

const dataUrlChunkSize=0x8000;

/**
 * Creates a base64 data url
 */
export const createConvoDataUrl=(contentType:string,data:Uint8Array):string=>{
    const chunks:string[]=[];
    for(let i=0;i<data.length;i+=dataUrlChunkSize){
        chunks.push(String.fromCharCode(...data.subarray(i,i+dataUrlChunkSize)));
    }
    return `data:${contentType};base64,${btoa(chunks.join(''))}`;
}

const dataUrlContentTypeReg=/^data:([^;,]+)/;

/**
 * Returns the content type of a data url
 */
export const getConvoDataUrlContentType=(dataUrl:string|null|undefined):string|undefined=>(
    dataUrl?dataUrlContentTypeReg.exec(dataUrl)?.[1]:undefined
);

/**
 * Returns the number of bytes encoded in a data url
 */
export const getConvoDataUrlByteSize=(dataUrl:string):number=>{
    const i=dataUrl.indexOf(',');
    if(i===-1){
        return 0;
    }
    const data=dataUrl.substring(i+1);
    if(!dataUrl.substring(0,i).endsWith(';base64')){
        return data.length;
    }
    return Math.floor(data.length*3/4)-(data.endsWith('==')?2:data.endsWith('=')?1:0);
}

/**
 * Creates a self-closing xml tag that references content included elsewhere in the conversation
 * @example <FILE_CONTENT name="example.png" path="@/path/to/example.png" reference-type="img-alt"/>
 */
export const createConvoImportReferenceTag=(tag:string,path:string,referenceType:string):string=>(
    `<${tag} name="${escapeHtml(getFileName(path))}" path="${escapeHtml(path)}" reference-type="${escapeHtml(referenceType)}"/>`
);

const escapeMarkdownAlt=(alt:string):string=>escapeConvo(alt.replace(/[[\]\\]/g,'\\$&'));

const imageContentTypes=['image/png','image/jpeg','image/gif','image/webp'];

/**
 * Converts image data urls into a user message of markdown images. The display path of each image
 * is used as the alt text.
 */
export const convoImageDataUrlImportHandler:ConvoDataUrlImportHandler={
    referenceType:convoImageReferenceType,
    canHandle:(contentType)=>imageContentTypes.includes(contentType),
    toConvo:({items,importStatement})=>`> ${importStatement.role??convoRoles.user}\n${
        items.map(i=>`![${escapeMarkdownAlt(i.displayPath)}](${i.module.content??''})`).join('\n\n')
    }`,
};

/**
 * Returns all registered data url import handlers followed by the built-in handlers
 */
export const getConvoDataUrlImportHandlers=():ConvoDataUrlImportHandler[]=>[
    ...convoDataUrlImportHandler.all(),
    convoImageDataUrlImportHandler,
];
