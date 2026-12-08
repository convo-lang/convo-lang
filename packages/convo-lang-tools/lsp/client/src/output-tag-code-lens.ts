import * as path from 'path';
import * as vscode from 'vscode';
import { commands, ExtensionContext, Uri, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt';
import { executeShellOutputTagAsync, getFileBlockArgs, getOutputTagFromArgsAsync, getOutputTags, HasArgs, outputPreviewChangeEmitter, outputPreviewContent, OutputTagCodeLensArgs } from './code-block-lib';
import { setClipboardUsingOutputTagAsync, showOutputDiffAsync } from './editor-transaction';


export const registerOutTagCommands=(context:ExtensionContext,ext:ConvoExt)=>{

    context.subscriptions.push(outputPreviewChangeEmitter);

    context.subscriptions.push(workspace.registerTextDocumentContentProvider('convo-output',{
        onDidChange:outputPreviewChangeEmitter.event,
        provideTextDocumentContent(uri:Uri):string{
            return outputPreviewContent.get(uri.toString()) ?? '';
        },
    }));

    context.subscriptions.push(commands.registerCommand('convo.output-tag-open',async (args?:OutputTagCodeLensArgs)=>{
        const targetPath=args?.targetPath;
        if(!targetPath){
            return;
        }
        try{
            const doc=await workspace.openTextDocument(Uri.file(targetPath));
            await window.showTextDocument(doc);
        }catch{
            void window.showInformationMessage(`${path.basename(targetPath)} does not exist yet. Showing the output diff instead.`);
            await showOutputDiffAsync(args);
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.output-tag-diff',async (args?:OutputTagCodeLensArgs)=>{
        if(!args){
            return;
        }
        const tag=await getOutputTagFromArgsAsync(args);
        if(!tag){
            void window.showErrorMessage('Unable to find output tag content for the selected target.');
            return;
        }
        await showOutputDiffAsync(tag);
    }));

    context.subscriptions.push(commands.registerCommand('convo.output-tag-copy',async (args?:OutputTagCodeLensArgs)=>{
        if(args){
            await setClipboardUsingOutputTagAsync(args);
        }
    }));

    context.subscriptions.push(commands.registerCommand('convo.output-tag-execute-shell',async (args:OutputTagCodeLensArgs|HasArgs)=>{
        args=getFileBlockArgs(args);
        await executeShellOutputTagAsync(context,args);
    }));

    context.subscriptions.push(commands.registerCommand('convo.output-tag-execute-shell-complete',async (args:OutputTagCodeLensArgs|HasArgs)=>{
        args=getFileBlockArgs(args);
        await executeShellOutputTagAsync(context,args?{...args,complete:true}:args);
    }));
}



/**
 * Adds code lenses above output blocks. File blocks and file operations are only applied as part
 * of editor transactions so their lenses are read-only.
 */
export class OutputTagCodeLensProvider implements vscode.CodeLensProvider
{
    public provideCodeLenses(document:vscode.TextDocument):vscode.CodeLens[]
    {
        const lenses:vscode.CodeLens[]=[];
        const outputTags=getOutputTags(document);

        for(const tag of outputTags){
            const args:OutputTagCodeLensArgs={targetPath:tag.targetPath,index:tag.index,documentUri:document.uri,codeBlock:tag.codeBlock};
            const add=(title:string,command:string,a:OutputTagCodeLensArgs=args)=>{
                lenses.push(new vscode.CodeLens(tag.range,{title,command,arguments:[a]}));
            }
            switch(tag.type){

                case 'file':
                    add('Open Output','convo.output-tag-open');
                    add('Open Diff','convo.output-tag-diff');
                    add('Copy Output','convo.output-tag-copy');
                    break;

                case 'shell':
                    add('Run Script','convo.output-tag-execute-shell',{...args,cwd:tag.cwd});
                    add('Run Script and complete','convo.output-tag-execute-shell-complete',{...args,cwd:tag.cwd,complete:true});
                    break;

                case 'op':
                    add('Preview','convo.file-op-preview');
                    break;
            }
        }

        return lenses;
    }
}
