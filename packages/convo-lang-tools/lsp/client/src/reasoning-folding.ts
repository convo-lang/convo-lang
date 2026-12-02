import { ExtensionContext, TextDocument, TextEditor, commands, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';

const configKey='foldReasoningMessages';
const reasoningLineReg=/^[ \t]*>[ \t]*reasoning[ \t]*$/;

/**
 * URIs of documents whose reasoning messages have been folded since they were opened
 */
const foldedUris=new Set<string>();

/**
 * Registers folding of `> reasoning` messages. Reasoning messages are folded the first time a
 * convo document is shown in the active editor and after completions add reasoning messages.
 * Folding is controlled by the `convo.foldReasoningMessages` setting.
 */
export const registerReasoningFolding=(context:ExtensionContext,ext:ConvoExt)=>{
    const onEditor=(editor:TextEditor|undefined)=>{
        const key=editor?.document.uri.toString();
        if(!editor || !key || foldedUris.has(key) || editor.document.languageId!=='source.convo'){
            return;
        }
        foldedUris.add(key);
        // folding ranges are computed after the editor is shown
        setTimeout(()=>void foldReasoningMessagesAsync(editor.document),300);
    }
    context.subscriptions.push(
        window.onDidChangeActiveTextEditor(onEditor),
        workspace.onDidCloseTextDocument(doc=>foldedUris.delete(doc.uri.toString())),
    );
    onEditor(window.activeTextEditor);
}

/**
 * Folds the reasoning messages of the document that start at or after the given offset. Only the
 * active editor can be folded, so nothing is done if the document is not in the active editor.
 */
export const foldReasoningMessagesAsync=async (document:TextDocument,fromOffset=0):Promise<void>=>{
    if(!workspace.getConfiguration('convo').get<boolean>(configKey,true)){
        return;
    }
    if(window.activeTextEditor?.document.uri.toString()!==document.uri.toString()){
        return;
    }
    const lines:number[]=[];
    for(let i=document.positionAt(fromOffset).line;i<document.lineCount;i++){
        if(reasoningLineReg.test(document.lineAt(i).text)){
            lines.push(i);
        }
    }
    if(lines.length){
        await commands.executeCommand('editor.fold',{levels:1,selectionLines:lines});
    }
}
