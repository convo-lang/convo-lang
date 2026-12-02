import { ExtensionContext, Range, Uri, WorkspaceEdit, commands, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';

/**
 * Message sent to the model to continue a response cut off by the output limit
 */
export const convoContinueMessage='Your previous response was cut off by the output limit. Continue exactly where you left off without repeating content.';

const endsWithUserReg=/(^|\n)[ \t]*>[ \t]*user[ \t]*$/;

/**
 * Registers the `convo.continue` command. The command adds a user message asking the model to
 * continue a response cut off by the output limit, then completes the conversation. If the
 * document ends with an empty user message the continue message is added to it.
 */
export const registerContinueCommand=(context:ExtensionContext,ext:ConvoExt)=>{
    context.subscriptions.push(commands.registerCommand('convo.continue',continueAsync));
}

const continueAsync=async (uri?:Uri)=>{
    const document=uri instanceof Uri?await workspace.openTextDocument(uri):window.activeTextEditor?.document;
    if(document?.languageId!=='source.convo'){
        return;
    }
    await window.showTextDocument(document,{preview:false});

    const text=document.getText();
    const trimmedLength=text.trimEnd().length;
    const insert=(
        endsWithUserReg.test(text.substring(0,trimmedLength))?
            `\n${convoContinueMessage}\n`
        :
            `${trimmedLength?'\n\n':''}> user\n${convoContinueMessage}\n`
    );

    const edit=new WorkspaceEdit();
    edit.replace(document.uri,new Range(document.positionAt(trimmedLength),document.positionAt(text.length)),insert);
    if(!await workspace.applyEdit(edit)){
        void window.showErrorMessage('Failed to add continue message');
        return;
    }
    await commands.executeCommand('convo.complete');
}
