import type { ConvoExecutionContext } from './ConvoExecutionContext.js';
import { convoDescriptionToComment, convoLabeledScopeParamsToObj } from './convo-lib.js';
import { parseConvoCode } from './convo-parser.js';
import type { ConvoScope, ConvoToolFunction, ConvoToolLanguageHandler } from './convo-types.js';

/**
 * Marker placed on its own line in a comment to define or mark a tool function. The marker can be
 * followed by a convo function definition or be used alone when importing using `!extern`.
 */
export const convoToolMarker='@convo';

const markerReg=/^@convo\s*$/;
const definitionStartReg=/^\s*>/;
const tagLineReg=/^\s*@/;

/**
 * Number of lines after a marker comment that are searched for the name of the marked function
 */
const nameLookAheadLines=4;

interface CommentBlock
{
    /**
     * Lines of the comment with comment syntax removed
     */
    lines:string[];
    startLine:number;
    endLine:number;
}

/**
 * A `@convo` marker found in source code
 */
export interface ConvoToolMarker
{
    /**
     * 1 based line number of the comment containing the marker
     */
    line:number;
    /**
     * Function defined by the comment. Undefined if the marker has no definition.
     */
    fn?:ConvoToolFunction;
    /**
     * Name of the function following the comment. Only defined when the marker has no definition.
     */
    name?:string;
}

const removeFirstSpace=(line:string)=>line.replace(/^ /,'');

const getCommentBlocks=(lines:string[],handler:ConvoToolLanguageHandler):CommentBlock[]=>{
    const prefixes=[...handler.lineComments].sort((a,b)=>b.length-a.length);
    const block=handler.blockComment;
    const blocks:CommentBlock[]=[];

    for(let i=0;i<lines.length;i++){
        const trimmed=lines[i]?.trim()??'';

        if(block && trimmed.startsWith(block.open)){
            const out:string[]=[];
            let end=i;
            for(;end<lines.length;end++){
                let line=lines[end]?.trim()??'';
                line=(end===i?
                    line.substring(block.open.length).replace(/^\*+(?!\/)/,'')
                :
                    line.replace(/^\*(?!\/)/,'')
                );
                const close=line.indexOf(block.close);
                if(close!==-1){
                    out.push(removeFirstSpace(line.substring(0,close)));
                    break;
                }
                out.push(removeFirstSpace(line));
            }
            end=Math.min(end,lines.length-1);
            blocks.push({lines:out,startLine:i,endLine:end});
            i=end;
            continue;
        }

        if(!prefixes.some(p=>trimmed.startsWith(p))){
            continue;
        }
        const out:string[]=[];
        let end=i;
        for(;end<lines.length;end++){
            const t=lines[end]?.trim()??'';
            const prefix=prefixes.find(p=>t.startsWith(p));
            if(!prefix){
                break;
            }
            out.push(removeFirstSpace(t.substring(prefix.length)));
        }
        blocks.push({lines:out,startLine:i,endLine:end-1});
        i=end-1;
    }

    return blocks;
}

const createPatternRegex=(pattern:RegExp,global:boolean)=>new RegExp(
    pattern.source,
    pattern.flags.replace(/[gym]/g,'')+(global?'gm':'m')
);

const matchFunctionName=(pattern:RegExp,text:string):string|undefined=>{
    return createPatternRegex(pattern,false).exec(text)?.groups?.['name'];
}

const parseConvoToolDefinition=(description:string[],definition:string[],line:number):ConvoToolFunction=>{
    const src=definition.join('\n').trim();
    const r=parseConvoCode(src);
    if(r.error){
        throw new Error(`Invalid @convo definition at line ${line}: ${r.error.message}`);
    }
    const msgs=r.result??[];
    const fn=msgs[0]?.fn;
    if(msgs.length!==1 || !fn || fn.call || fn.topLevel || !(fn.extern || fn.local)){
        throw new Error(`@convo definition at line ${line} must define a single function using the extern or local modifier`);
    }
    const text=description.join('\n').trim();
    return {
        name:fn.name,
        params:fn.paramType?undefined:fn.params.map(p=>p.label??''),
        local:fn.local?true:undefined,
        convo:`${text?convoDescriptionToComment(text)+'\n':''}${src}`,
    };
}

/**
 * Finds all `@convo` markers in the comments of source code. Markers with a definition are
 * parsed and validated.
 */
export const getConvoToolMarkers=(source:string,handler:ConvoToolLanguageHandler):ConvoToolMarker[]=>{
    const lines=source.split(/\r?\n/);
    const markers:ConvoToolMarker[]=[];

    for(const block of getCommentBlocks(lines,handler)){
        const markerIndex=block.lines.findIndex(l=>markerReg.test(l.trim()));
        if(markerIndex===-1){
            continue;
        }
        const line=block.startLine+1;
        const body=block.lines.slice(markerIndex+1);
        const gt=body.findIndex(l=>definitionStartReg.test(l));

        if(gt!==-1){
            let start=gt;
            while(start>0 && tagLineReg.test(body[start-1]??'')){
                start--;
            }
            markers.push({line,fn:parseConvoToolDefinition(body.slice(0,start),body.slice(start),line)});
            continue;
        }

        const next=lines.slice(block.endLine+1,block.endLine+1+nameLookAheadLines).join('\n');
        const name=matchFunctionName(handler.functionPattern,next);
        if(!name){
            throw new Error(`No function found after @convo marker at line ${line}`);
        }
        markers.push({line,name});
    }

    return markers;
}

/**
 * Returns the names of all functions in source code matched by the function pattern of the handler
 */
export const scanConvoToolFunctionNames=(source:string,handler:ConvoToolLanguageHandler):string[]=>{
    const names:string[]=[];
    for(const match of source.matchAll(createPatternRegex(handler.functionPattern,true))){
        const name=match.groups?.['name'];
        if(name && !names.includes(name)){
            names.push(name);
        }
    }
    return names;
}

/**
 * Returns the tool functions defined by source code.
 *
 * - Functions with a `@convo` definition override discovered functions with the same name.
 * - Markers without a definition are only allowed when `extern` is true or the function was
 *   discovered by the handler.
 * - When `extern` is true and no functions are found, all functions matching the function pattern
 *   of the handler are returned.
 *
 * @param source Source code of the file
 * @param handler Handler of the language of the file
 * @param extern If true the import uses the `!extern` modifier
 * @param discovered Functions discovered by the handler, such as functions found using ts-morph
 */
export const getConvoToolFunctions=(
    source:string,
    handler:ConvoToolLanguageHandler,
    extern:boolean,
    discovered:ConvoToolFunction[]=[]
):ConvoToolFunction[]=>{
    const fns=new Map<string,ConvoToolFunction>(discovered.map(f=>[f.name,f]));
    const defined=new Set<string>();

    for(const marker of getConvoToolMarkers(source,handler)){
        if(marker.fn){
            if(defined.has(marker.fn.name)){
                throw new Error(`Duplicate @convo definition for function ${marker.fn.name} at line ${marker.line}`);
            }
            defined.add(marker.fn.name);
            fns.set(marker.fn.name,marker.fn);
        }else if(marker.name && !fns.has(marker.name)){
            if(!extern){
                throw new Error(
                    `Function ${marker.name} at line ${marker.line} is marked with @convo but has no definition. `+
                    'Definitions are only optional when importing using the !extern modifier'
                );
            }
            fns.set(marker.name,{name:marker.name});
        }
    }

    if(extern && !fns.size){
        for(const name of scanConvoToolFunctionNames(source,handler)){
            fns.set(name,{name});
        }
    }

    return [...fns.values()];
}

/**
 * Returns the convo source for the definitions of tool functions. Imports using `!extern` do not
 * add convo since the function signatures are defined in a convo file.
 */
export const getConvoToolConvo=(functions:ConvoToolFunction[],extern:boolean):string=>{
    if(extern){
        return '';
    }
    return functions.map(f=>f.convo).filter(c=>c).join('\n\n');
}

/**
 * Returns the handler registered for the extension of the given path
 */
export const findConvoToolLanguageHandler=(path:string,handlers:ConvoToolLanguageHandler[]):ConvoToolLanguageHandler|undefined=>{
    const lower=path.toLowerCase();
    return handlers.find(h=>h.extensions.some(e=>lower.endsWith(e)));
}

/**
 * Converts the scope of a call to a tool function into positional arguments. When the call uses
 * labeled arguments the arguments are ordered using the declared parameters. Declared parameters
 * default to the parameters of the function declared in the current conversation.
 *
 * @param scope Scope passed to the extern scope function
 * @param ctx Execution context passed to the extern scope function
 * @param fnName Name of the called function
 * @param params Names of the declared parameters in order
 */
export const getConvoToolCallArgs=(
    scope:ConvoScope,
    ctx:ConvoExecutionContext,
    fnName:string,
    params?:string[]
):any[]=>{
    const values=scope.paramValues??[];
    if(!scope.labels){
        return values;
    }
    const declared=params??ctx.convo.conversation?.messages
        .find(m=>m.fn && !m.fn.call && !m.fn.topLevel && m.fn.name===fnName)
        ?.fn?.params.map(p=>p.label??'');
    if(!declared?.length){
        return values;
    }
    const labeled=convoLabeledScopeParamsToObj(scope);
    return declared.map(name=>labeled[name]);
}
