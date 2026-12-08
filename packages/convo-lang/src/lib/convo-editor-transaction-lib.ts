import { escapeRegex, getErrorMessage, uuid } from '@iyio/common';
import { convoFileOpTagName, getConvoBlockFindReplace, getConvoBlockInsertContent } from './convo-code-block-lib.js';
import { ConvoEditorContentRange, ConvoEditorFile, ConvoEditorFileContent, ConvoEditorFileSystem, ConvoEditorFlushGroup, ConvoEditorOperation, ConvoEditorPreviewFile, ConvoEditorPreviewResult, ConvoEditorStep, ConvoEditorTransaction, ConvoEditorTransactionEndReason, ConvoEditorTransactionError, ConvoEditorTransactionErrorCode, ConvoEditorTransactionResult, ConvoEditorTransactionStatus } from './convo-editor-transaction-types.js';
import { ConvoCodeBlock, ConvoMessage } from './convo-types.js';

const globReg=/[*?{}[\]]/;
const fileModeReg=/^([0-7]{3,4}|[+-][rwx]+)$/;

export interface ConvoEditorStepOptions
{
    /**
     * Resolves paths of file blocks and file operations. Thrown errors fail the transaction.
     */
    resolvePath?:(path:string,block:ConvoCodeBlock)=>string;
}

/**
 * Returns true if the block is a file block defining a `target-output-path`
 */
export const isConvoEditorFileBlock=(block:ConvoCodeBlock):boolean=>'target-output-path' in block.attributes;

/**
 * Returns true if the block is a runnable script
 */
export const isConvoEditorScriptBlock=(block:ConvoCodeBlock):boolean=>'target-shell-type' in block.attributes;

export const isConvoEditorGlob=(path:string):boolean=>globReg.test(path);

/**
 * Converts a glob to a regex. `*` matches within a directory and `**` matches any depth.
 * `**.ts` is treated as `**\/*.ts`. Backslashes are treated as forward slashes.
 */
export const convoEditorGlobToRegex=(glob:string):RegExp=>{
    const normalized=glob.replace(/\\/g,'/').replace(/\*\*(?=[^/])/g,'**/*');
    const src=normalized.split(/(\*\*\/|\*\*|\*|\?)/).map(p=>(
        p==='**/'?
            '(?:.*/)?'
        :p==='**'?
            '.*'
        :p==='*'?
            '[^/]*'
        :p==='?'?
            '[^/]'
        :
            escapeRegex(p)
    )).join('');
    return new RegExp(`^${src}$`);
}

class ConvoEditorOperationError extends Error
{
    public readonly code:ConvoEditorTransactionErrorCode;

    public constructor(code:ConvoEditorTransactionErrorCode,message:string)
    {
        super(message);
        this.code=code;
    }
}

interface OpenTransaction
{
    tx:ConvoEditorTransaction;
    first?:number;
    last?:number;
    flushIndex:number;
}

/**
 * Groups the code blocks of the messages into transactions and scripts in the order they are
 * applied. Files are not read.
 *
 * - Each message is an implicit transaction unless a manual transaction is open
 * - START_EDITOR_TRANSACTION starts a manual transaction that stays open across messages. Nested
 *   starts are ignored.
 * - FLUSH, COMMIT and ABORT tags without a manual transaction apply to the implicit transaction
 * - Scripts commit the open transaction before running. Manual transactions continue after the script.
 * - Manual transactions never committed or aborted are left open and are not applied
 */
export const getConvoEditorSteps=(messages:ConvoMessage[],options:ConvoEditorStepOptions={}):ConvoEditorStep[]=>{
    const steps:ConvoEditorStep[]=[];
    let open:OpenTransaction|undefined;

    const start=(manual:boolean,continuedFrom?:string):OpenTransaction=>{
        open={
            tx:{id:uuid(),key:'',status:'open',manual,messageIndexes:[],operations:[],files:[]},
            flushIndex:0,
        };
        if(continuedFrom){
            open.tx.continuedFrom=continuedFrom;
        }
        return open;
    }

    const touch=(o:OpenTransaction,block:ConvoCodeBlock,messageIndex:number)=>{
        o.first??=block.index;
        o.last=block.index;
        if(!o.tx.messageIndexes.includes(messageIndex)){
            o.tx.messageIndexes.push(messageIndex);
        }
    }

    const end=(o:OpenTransaction,status:ConvoEditorTransactionStatus,reason?:ConvoEditorTransactionEndReason)=>{
        open=undefined;
        const tx=o.tx;
        tx.key=`${o.first??''}-${o.last??''}`;
        if(tx.status!=='failed'){
            tx.status=status;
        }
        if(reason){
            tx.endReason=reason;
        }
        if(tx.status==='failed' || tx.operations.some(op=>op.type!=='flush')){
            steps.push({type:'transaction',transaction:tx});
        }
    }

    for(let mi=0;mi<messages.length;mi++){
        for(const block of messages[mi]?.codeBlocks??[]){
            const tag=block.editorTransaction;
            if(tag){
                if(tag==='start'){
                    if(open?.tx.manual){
                        touch(open,block,mi);
                        continue;
                    }
                    if(open){
                        end(open,'ready','commit');
                    }
                    const o=start(true);
                    o.tx.startBlockIndex=block.index;
                    touch(o,block,mi);
                }else if(tag==='flush'){
                    const o=open??start(false);
                    touch(o,block,mi);
                    o.tx.operations.push({id:uuid(),type:'flush',path:'',flushIndex:o.flushIndex,blockIndex:block.index,messageIndex:mi,block});
                    o.flushIndex++;
                }else if(open){
                    touch(open,block,mi);
                    open.tx.endBlockIndex=block.index;
                    end(open,tag==='commit'?'ready':'aborted',tag);
                }
                continue;
            }

            if(isConvoEditorScriptBlock(block)){
                const manual=open?.tx.manual?open.tx:undefined;
                if(open){
                    open.tx.endBlockIndex=block.index;
                    end(open,'ready','script');
                }
                steps.push({type:'script',block,messageIndex:mi});
                if(manual){
                    start(true,manual.id);
                }
                continue;
            }

            const op=createOperation(block,mi,open?.flushIndex??0,options);
            if(op===undefined){
                continue;
            }
            const o=open??start(false);
            touch(o,block,mi);
            if(typeof op === 'string'){
                failTransaction(o.tx,{code:'invalid-operation',message:op,blockIndex:block.index});
            }else{
                o.tx.operations.push(op);
            }
        }
        if(open && !open.tx.manual){
            end(open,'ready','message-end');
        }
    }

    if(open){
        end(open,'open');
    }

    return steps;
}

const failTransaction=(tx:ConvoEditorTransaction,error:ConvoEditorTransactionError)=>{
    if(tx.status==='failed'){
        return;
    }
    tx.status='failed';
    tx.error=error;
}

/**
 * Creates an operation for a file block or file operation. Returns undefined if the block is not
 * an editor block and an error message if the block is invalid.
 */
const createOperation=(
    block:ConvoCodeBlock,
    messageIndex:number,
    flushIndex:number,
    options:ConvoEditorStepOptions
):ConvoEditorOperation|string|undefined=>{
    const isFile=isConvoEditorFileBlock(block);
    if(!isFile && block.tagName!==convoFileOpTagName){
        return undefined;
    }
    const base={id:uuid(),path:'',flushIndex,blockIndex:block.index,messageIndex,block};
    const resolve=(p:string)=>options.resolvePath?options.resolvePath(p,block):p;
    try{
        if(isFile){
            const target=block.attributes['target-output-path'];
            if(!target){
                return 'target-output-path attribute is empty';
            }
            const path=resolve(target);
            if(block.findReplace){
                const {find,replaceWith}=getConvoBlockFindReplace(block);
                if(!find){
                    return `find-replace block for ${target} has no content to find`;
                }
                return {
                    ...base,
                    type:'find-replace',
                    path,
                    findReplace:{find,replaceWith,count:block.findReplace==='all'?'all':Math.max(1,block.findReplace)},
                };
            }
            if(block.insertMode){
                return {...base,type:block.insertMode,path,content:getConvoBlockInsertContent(block),noNewline:block.noNewline};
            }
            return {...base,type:'write',path,content:block.content};
        }

        const a=block.attributes;
        switch(block.fileOp){

            case 'rename':{
                const from=a['from'];
                const to=a['to'];
                if(!from || !to){
                    return 'rename requires the from and to attributes';
                }
                if(isConvoEditorGlob(from) || isConvoEditorGlob(to)){
                    return 'rename does not support globs';
                }
                return {...base,type:'rename',path:resolve(from),destPath:resolve(to)};
            }

            case 'delete':
            case 'setMode':{
                const p=a['path'];
                if(!p){
                    return `${block.fileOp} requires the path attribute`;
                }
                if(block.fileOp==='delete'){
                    return {...base,type:'delete',path:resolve(p)};
                }
                const mode=a['mode'];
                if(!mode || !fileModeReg.test(mode)){
                    return `Invalid mode - ${mode??''}`;
                }
                return {...base,type:'setMode',path:resolve(p),mode};
            }

            default:
                return `Unknown file operation - ${a['op']??''}`;
        }
    }catch(ex){
        return getErrorMessage(ex);
    }
}

/**
 * Returns the transaction containing the operation created from the given block
 */
export const getConvoEditorTransactionForBlock=(steps:ConvoEditorStep[],blockIndex:number):ConvoEditorTransaction|undefined=>{
    for(const step of steps){
        if(step.type==='transaction' && (
            step.transaction.operations.some(o=>o.blockIndex===blockIndex) ||
            step.transaction.error?.blockIndex===blockIndex
        )){
            return step.transaction;
        }
    }
    return undefined;
}

/**
 * Returns the operations of the transaction grouped by flush point. Flush operations are not included.
 */
export const getConvoEditorFlushGroups=(tx:ConvoEditorTransaction):ConvoEditorFlushGroup[]=>{
    const groups:ConvoEditorFlushGroup[]=[];
    for(const op of tx.operations){
        if(op.type==='flush'){
            continue;
        }
        let group=groups.find(g=>g.index===op.flushIndex);
        if(!group){
            group={index:op.flushIndex,operations:[]};
            groups.push(group);
        }
        group.operations.push(op);
    }
    return groups.sort((a,b)=>a.index-b.index);
}

/**
 * Returns the content of an in memory file
 */
export const joinConvoEditorFileContent=(file:ConvoEditorFile):string=>file.content.map(c=>c.value).join('');

/**
 * Unlocks the content of all files. Neighboring parts created by the same operation are merged.
 * After flushing, find-replace operations can match content created by previous operations.
 */
export const flushConvoEditorTransaction=(tx:ConvoEditorTransaction)=>{
    for(const file of tx.files){
        const merged:ConvoEditorFileContent[]=[];
        for(const part of file.content){
            const prev=merged[merged.length-1];
            if(prev && prev.operationId===part.operationId){
                prev.value+=part.value;
                continue;
            }
            merged.push(part.operationId?{operationId:part.operationId,value:part.value}:{value:part.value});
        }
        file.content.splice(0,file.content.length,...merged);
    }
}

type HistoryEvent={type:'delete',path:string}|{type:'rename',from:string,to:string};

const isWithin=(path:string,dir:string):boolean=>{
    if(!path.startsWith(dir)){
        return false;
    }
    const next=path[dir.length];
    return next===undefined || next==='/' || next==='\\' || dir.endsWith('/') || dir.endsWith('\\');
}

const replacePrefix=(path:string,from:string,to:string):string=>to+path.substring(from.length);

/**
 * Builds the in memory files of the transaction by applying its operations in order. Files are
 * only read when needed by append, prepend and find-replace operations. Flush operations unlock
 * content. Nothing is written to disk.
 */
export const buildConvoEditorTransactionAsync=async (
    tx:ConvoEditorTransaction,
    fs:ConvoEditorFileSystem
):Promise<ConvoEditorTransactionResult>=>{
    if(tx.error?.code==='invalid-operation'){
        return {success:false,transaction:tx,error:tx.error,changedPaths:[]};
    }
    delete tx.error;
    tx.files=[];
    const history:HistoryEvent[]=[];

    const findFile=(path:string)=>tx.files.find(f=>!f.deleted && f.path===path);

    /**
     * Maps a path in the transaction back to its path on disk
     */
    const getSourcePath=(path:string):string|undefined=>{
        for(let i=history.length-1;i>=0;i--){
            const e=history[i];
            if(!e){
                continue;
            }
            if(e.type==='delete'){
                if(isWithin(path,e.path)){
                    return undefined;
                }
            }else if(isWithin(path,e.to)){
                path=replacePrefix(path,e.to,e.from);
            }else if(isWithin(path,e.from)){
                return undefined;
            }
        }
        return path;
    }

    /**
     * Maps a path on disk to its path in the transaction
     */
    const mapForward=(path:string):string|undefined=>{
        for(const e of history){
            if(e.type==='delete'){
                if(isWithin(path,e.path)){
                    return undefined;
                }
            }else if(isWithin(path,e.from)){
                path=replacePrefix(path,e.from,e.to);
            }
        }
        return path;
    }

    const fsAsync=async <T>(fn:()=>Promise<T>):Promise<T>=>{
        try{
            return await fn();
        }catch(ex){
            throw new ConvoEditorOperationError('fs-error',getErrorMessage(ex));
        }
    }

    const getFileAsync=async (path:string,load:boolean):Promise<ConvoEditorFile>=>{
        let file=findFile(path);
        if(!file){
            const sourcePath=getSourcePath(path);
            file={id:uuid(),path,content:[],loaded:!sourcePath,modified:false};
            if(sourcePath){
                file.sourcePath=sourcePath;
            }else{
                file.exists=false;
            }
            tx.files.push(file);
        }
        if(load && !file.loaded){
            const src=file.sourcePath;
            const text=src?await fsAsync(()=>fs.readFileAsync(src)):undefined;
            file.loaded=true;
            file.exists=text!==undefined;
            if(text===undefined){
                delete file.sourcePath;
            }
            file.content=text?[{value:text}]:[];
        }
        return file;
    }

    const existsAsync=async (path:string):Promise<boolean>=>{
        const file=findFile(path);
        if(file && (file.modified || file.exists===true)){
            return true;
        }
        if(file?.exists===false || tx.files.some(f=>!f.deleted && f.modified && isWithin(f.path,path))){
            return file?.exists===false?false:true;
        }
        const src=file?file.sourcePath:getSourcePath(path);
        if(!src){
            return false;
        }
        if(!fs.existsAsync){
            return true;
        }
        return await fsAsync(()=>fs.existsAsync?.(src)??Promise.resolve(true));
    }

    const matchPathsAsync=async (op:ConvoEditorOperation):Promise<string[]>=>{
        if(!isConvoEditorGlob(op.path)){
            if(!await existsAsync(op.path)){
                throw new ConvoEditorOperationError('not-found',`No file or directory found at ${op.path}`);
            }
            return [op.path];
        }
        if(!fs.matchFilesAsync){
            throw new ConvoEditorOperationError('invalid-operation',`Glob paths are not supported - ${op.path}`);
        }
        const reg=convoEditorGlobToRegex(op.path);
        const matched=new Set<string>();
        const diskPaths=await fsAsync(()=>fs.matchFilesAsync?.(op.path)??Promise.resolve([]));
        for(const p of diskPaths){
            const mapped=mapForward(p);
            if(mapped){
                matched.add(mapped);
            }
        }
        for(const f of tx.files){
            if(!f.deleted && (f.modified || f.exists) && reg.test(f.path.replace(/\\/g,'/'))){
                matched.add(f.path);
            }
        }
        if(!matched.size){
            throw new ConvoEditorOperationError('not-found',`No files matched ${op.path}`);
        }
        return [...matched].sort((a,b)=>a.localeCompare(b));
    }

    for(const op of tx.operations){
        try{
            switch(op.type){

                case 'flush':
                    flushConvoEditorTransaction(tx);
                    break;

                case 'write':{
                    const file=await getFileAsync(op.path,false);
                    if(file.content.some(c=>c.locked)){
                        throw new ConvoEditorOperationError(
                            'locked-overwrite',
                            `Full file replacement of ${op.path} overwrites content changed by a previous block in the same transaction. Flush the transaction first.`
                        );
                    }
                    file.content=op.content?[{operationId:op.id,value:op.content}]:[];
                    file.loaded=true;
                    file.modified=true;
                    file.lastContentOperationId=op.id;
                    break;
                }

                case 'append':
                case 'prepend':{
                    const file=await getFileAsync(op.path,true);
                    const value=op.content??'';
                    if(op.type==='append'){
                        const text=joinConvoEditorFileContent(file);
                        const sep=(!op.noNewline && text && !text.endsWith('\n'))?'\n':'';
                        if(sep+value){
                            file.content.push({operationId:op.id,locked:true,value:sep+value});
                        }
                    }else if(value){
                        file.content.unshift({operationId:op.id,locked:true,value});
                    }
                    file.modified=true;
                    file.lastContentOperationId=op.id;
                    break;
                }

                case 'find-replace':{
                    const file=await getFileAsync(op.path,true);
                    const count=op.findReplace?applyFindReplace(file.content,op):0;
                    if(op.findReplace){
                        op.findReplace.replaceCount=count;
                    }
                    if(!count){
                        throw new ConvoEditorOperationError(
                            'not-found',
                            file.exists===false?
                                `find-replace target file not found - ${op.path}`
                            :
                                `find-replace content not found in ${op.path}. The content may not exist or may overlap content changed by a previous block in the same transaction.`
                        );
                    }
                    file.modified=true;
                    file.lastContentOperationId=op.id;
                    break;
                }

                case 'rename':{
                    const dest=op.destPath??'';
                    if(!await existsAsync(op.path)){
                        throw new ConvoEditorOperationError('not-found',`File not found - ${op.path}`);
                    }
                    if(await existsAsync(dest)){
                        throw new ConvoEditorOperationError('invalid-operation',`Target already exists - ${dest}`);
                    }
                    for(const f of tx.files){
                        if(!f.deleted && isWithin(f.path,op.path)){
                            f.path=replacePrefix(f.path,op.path,dest);
                        }
                    }
                    history.push({type:'rename',from:op.path,to:dest});
                    break;
                }

                case 'delete':{
                    const paths=await matchPathsAsync(op);
                    op.matchedPaths=paths;
                    for(const p of paths){
                        for(const f of tx.files){
                            if(!f.deleted && isWithin(f.path,p)){
                                f.deleted=true;
                            }
                        }
                        history.push({type:'delete',path:p});
                    }
                    break;
                }

                case 'setMode':
                    op.matchedPaths=await matchPathsAsync(op);
                    break;
            }
        }catch(ex){
            tx.error=toTransactionError(ex,op);
            return {success:false,transaction:tx,error:tx.error,changedPaths:[]};
        }
    }

    return {success:true,transaction:tx,writtenPaths:[],changedPaths:[]};
}

const toTransactionError=(ex:unknown,op?:ConvoEditorOperation):ConvoEditorTransactionError=>{
    const error:ConvoEditorTransactionError={
        code:ex instanceof ConvoEditorOperationError?ex.code:'fs-error',
        message:getErrorMessage(ex),
    };
    if(op){
        error.operationId=op.id;
        if(op.blockIndex!==undefined){
            error.blockIndex=op.blockIndex;
        }
    }
    return error;
}

/**
 * Replaces matches of a find-replace operation in the unlocked content of a file. Finds can span
 * neighboring unlocked parts but never locked parts. Replacements are inserted as locked content
 * and empty parts are dropped. The content array is mutated. Returns the number of replacements.
 */
const applyFindReplace=(parts:ConvoEditorFileContent[],op:ConvoEditorOperation):number=>{
    const fr=op.findReplace;
    if(!fr?.find){
        return 0;
    }
    let remaining=fr.count==='all'?Number.MAX_SAFE_INTEGER:fr.count;
    let replaced=0;
    const out:ConvoEditorFileContent[]=[];
    let i=0;
    while(i<parts.length){
        const part=parts[i];
        if(!part){
            i++;
            continue;
        }
        if(part.locked){
            out.push(part);
            i++;
            continue;
        }
        let e=i;
        while(e<parts.length && !parts[e]?.locked){
            e++;
        }
        const run=parts.slice(i,e);
        const text=run.map(r=>r.value).join('');
        let cursor=0;
        while(remaining>0){
            const m=text.indexOf(fr.find,cursor);
            if(m===-1){
                break;
            }
            out.push(...sliceRun(run,cursor,m));
            if(fr.replaceWith){
                out.push({operationId:op.id,locked:true,value:fr.replaceWith});
            }
            cursor=m+fr.find.length;
            remaining--;
            replaced++;
        }
        out.push(...sliceRun(run,cursor,text.length));
        i=e;
    }
    parts.splice(0,parts.length,...out);
    return replaced;
}

/**
 * Returns the parts of a run of content covering the given range of the joined run content
 */
const sliceRun=(run:ConvoEditorFileContent[],from:number,to:number):ConvoEditorFileContent[]=>{
    const out:ConvoEditorFileContent[]=[];
    let offset=0;
    for(const r of run){
        const s=Math.max(from,offset);
        const e=Math.min(to,offset+r.value.length);
        if(e>s){
            out.push({...r,value:r.value.substring(s-offset,e-offset)});
        }
        offset+=r.value.length;
    }
    return out;
}

/**
 * Builds the transaction and returns the final content of each changed file along with the ranges
 * of content created by each operation. Nothing is written to disk.
 */
export const previewConvoEditorTransactionAsync=async (
    tx:ConvoEditorTransaction,
    fs:ConvoEditorFileSystem
):Promise<ConvoEditorPreviewResult>=>{
    const built=await buildConvoEditorTransactionAsync(tx,fs);
    if(built.success){
        flushConvoEditorTransaction(tx);
    }
    const files:ConvoEditorPreviewFile[]=[];
    for(const file of tx.files){
        if(!file.modified && !file.deleted && file.path===file.sourcePath){
            continue;
        }
        const preview:ConvoEditorPreviewFile={
            file,
            path:file.path,
            deleted:file.deleted??false,
            ranges:file.loaded?getContentRanges(file.content):[],
        };
        if(file.sourcePath){
            preview.sourcePath=file.sourcePath;
        }
        if(file.loaded && !file.deleted){
            preview.content=joinConvoEditorFileContent(file);
        }
        files.push(preview);
    }
    return built.success?{success:true,transaction:tx,files}:{success:false,transaction:tx,files,error:built.error};
}

const getContentRanges=(parts:ConvoEditorFileContent[]):ConvoEditorContentRange[]=>{
    const ranges:ConvoEditorContentRange[]=[];
    let offset=0;
    for(const part of parts){
        const end=offset+part.value.length;
        if(part.operationId){
            const prev=ranges[ranges.length-1];
            if(prev && prev.operationId===part.operationId && prev.end===offset){
                prev.end=end;
            }else{
                ranges.push({operationId:part.operationId,start:offset,end});
            }
        }
        offset=end;
    }
    return ranges;
}

/**
 * Builds and commits the transaction. Operations are applied to disk strictly in order. A modified
 * file is written at the position of its last content operation using its final content. Open,
 * aborted and failed transactions are not committed.
 */
export const commitConvoEditorTransactionAsync=async (
    tx:ConvoEditorTransaction,
    fs:ConvoEditorFileSystem
):Promise<ConvoEditorTransactionResult>=>{
    if(tx.status!=='ready' && tx.status!=='committed'){
        const error:ConvoEditorTransactionError=tx.error??{
            code:tx.status==='open'?'unclosed':'invalid-operation',
            message:`Unable to commit ${tx.status} transaction`,
        };
        return {success:false,transaction:tx,error,changedPaths:[]};
    }

    const built=await buildConvoEditorTransactionAsync(tx,fs);
    if(!built.success){
        tx.status='failed';
        return built;
    }
    flushConvoEditorTransaction(tx);

    const writtenPaths:string[]=[];
    const changedPaths:string[]=[];
    for(const op of tx.operations){
        try{
            switch(op.type){

                case 'write':
                case 'append':
                case 'prepend':
                case 'find-replace':{
                    const file=tx.files.find(f=>f.lastContentOperationId===op.id);
                    if(file){
                        await fs.writeFileAsync(op.path,joinConvoEditorFileContent(file));
                        writtenPaths.push(op.path);
                        changedPaths.push(op.path);
                    }
                    break;
                }

                case 'rename':
                    await fs.renameAsync(op.path,op.destPath??'');
                    changedPaths.push(op.path,op.destPath??'');
                    break;

                case 'delete':
                    for(const p of op.matchedPaths??[]){
                        await fs.deleteAsync(p);
                        changedPaths.push(p);
                    }
                    break;

                case 'setMode':
                    for(const p of op.matchedPaths??[]){
                        await fs.setModeAsync(p,op.mode??'');
                        changedPaths.push(p);
                    }
                    break;
            }
        }catch(ex){
            tx.status='failed';
            tx.error={...toTransactionError(ex,op),code:'fs-error'};
            return {success:false,transaction:tx,error:tx.error,changedPaths};
        }
    }

    tx.status='committed';
    return {success:true,transaction:tx,writtenPaths,changedPaths};
}
