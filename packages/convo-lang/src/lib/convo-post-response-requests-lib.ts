import { getDirectoryName, isRooted, joinPaths, normalizePath } from '@iyio/common';
import type { Conversation } from './Conversation.js';
import { parseConvoCodeBlockAttributes } from './convo-code-block-lib.js';
import { convoRoles, convoVars } from './convo-lib.js';
import { isConvoProjectPath, resolveConvoProjectPath } from './convo-project-config-lib.js';

/**
 * Name of the XML tag post response requests are contained in
 */
export const convoPostResponseRequestsTagName='POST_RESPONSE_REQUESTS';

/**
 * Name of the self-closing request tag used to request a file to be imported
 */
export const convoImportFileRequestTagName='IMPORT_FILE_REQUEST';

/**
 * Name of the self-closing request tag used to request another response. Enabled by the
 * `std://auto-continue.convo` import.
 */
export const convoContinueRequestTagName='CONTINUE';

/**
 * Default max number of completions added by auto continuing
 */
export const defaultConvoMaxAutoCompletions=10;

/**
 * Content of the user message appended when auto continuing
 */
export const convoAutoContinueMessage='Please continue exactly where you left off';

/**
 * A single request defined in a `POST_RESPONSE_REQUESTS` tag
 */
export interface ConvoPostResponseRequest
{
    tagName:string;
    attributes:Record<string,string>;
}

const requestsReg=/<POST_RESPONSE_REQUESTS>([\s\S]*?)<\/POST_RESPONSE_REQUESTS>/g;
const requestReg=/<([\w-]+)(\s[^>]*?)?\/?>/g;

/**
 * Returns all requests defined in `POST_RESPONSE_REQUESTS` tags in order of appearance. Requests
 * are only returned if the last `POST_RESPONSE_REQUESTS` tag ends the content. Only whitespace is
 * allowed after its closing tag.
 */
export const parsePostResponseRequests=(content:string):ConvoPostResponseRequest[]=>{
    const blocks=[...content.matchAll(requestsReg)];
    const last=blocks[blocks.length-1];
    if(!last || content.substring((last.index??0)+last[0].length).trim()){
        return [];
    }
    const requests:ConvoPostResponseRequest[]=[];
    for(const block of blocks){
        for(const r of (block[1]??'').matchAll(requestReg)){
            requests.push({tagName:r[1]??'',attributes:parseConvoCodeBlockAttributes(r[2]??'')});
        }
    }
    return requests;
}

/**
 * Returns tags to place before the user message appended after a completion, based on the
 * post response requests of the last assistant message of the conversation. An empty string is
 * returned if the last message is not an assistant message or post response requests are not
 * enabled using the `__enablePostResponseRequests` variable.
 *
 * File import requests are enabled using the `__enableFileImportRequests` variable and are
 * converted to `!file` import tags. Requested paths outside of the project root are commented out
 * unless `__allowImportRequestAboveRoot` is true.
 */
export const getConvoPostResponseRequestUserMessagePrefixAsync=async (convo:Conversation):Promise<string>=>{
    const last=convo.messages[convo.messages.length-1];
    if(last?.role!==convoRoles.assistant || !last.content?.includes(convoPostResponseRequestsTagName)){
        return '';
    }

    const flat=convo.flat??await convo.flattenAsync(undefined,{setCurrent:false});
    const exe=flat.exe;
    if(!exe.getVar(convoVars.__enablePostResponseRequests) || !exe.getVar(convoVars.__enableFileImportRequests)){
        return '';
    }

    const allowAboveRoot=exe.getVar(convoVars.__allowImportRequestAboveRoot)?true:false;
    const root=convo.getProjectRoot();
    const file=exe.getVar(convoVars.__file);
    const baseDir=(file && (typeof file === 'string'))?getDirectoryName(file):root;

    const lines:string[]=[];
    for(const r of parsePostResponseRequests(last.content)){
        const path=r.attributes['path']?.trim();
        if(r.tagName!==convoImportFileRequestTagName || !path){
            continue;
        }
        if(/\s/.test(path) || path.startsWith('!')){
            lines.push(`// invalid import file request - ${JSON.stringify(path)}`);
        }else if(!allowAboveRoot && !isImportRequestPathInsideRoot(path,convo,root,baseDir)){
            lines.push(`// @import ${path} !file - outside of project root`);
        }else{
            lines.push(`@import ${path} !file`);
        }
    }

    return lines.length?`${lines.join('\n')}\n`:'';
}

const isImportRequestPathInsideRoot=(path:string,convo:Conversation,root:string,baseDir:string):boolean=>{
    let full:string;
    try{
        full=normalizePath(
            isConvoProjectPath(path)?
                resolveConvoProjectPath(path,root,convo.getProjectConfig().importAliases)
            :isRooted(path)?
                path
            :
                joinPaths(baseDir,path)
        );
    }catch{
        return false;
    }
    const r=normalizePath(root).replace(/\/$/,'');
    return !full.split('/').includes('..') && (full===r || full.startsWith(`${r}/`));
}
