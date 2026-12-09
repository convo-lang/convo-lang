import type MarkdownIt from 'markdown-it';
import * as path from 'path';
import { ExtensionContext, languages, window } from 'vscode';
import { LanguageClient, LanguageClientOptions, ServerOptions, TransportKind } from 'vscode-languageclient/node';
import { registerAnswerQuestionsCommand } from './answer-questions.js';
import { registerAtPathProvider } from './at-path-provider.js';
import { createConvoPathCompletionProvider } from './autocomplete-provider.js';
import { registerCodeBlockAppliedState } from './code-block-applied.js';
import { registerCodeBlockGoToEnd } from './code-block-go-to-end.js';
import { registerCodeBlockReview } from './code-block-review.js';
import { registerCodeBlockTreeMode } from './code-block-tree.js';
import { registerCompletionCommands } from './completion-provider.js';
import { registerContinueCommand } from './continue-completion.js';
import { registerConvoCodeBlockView } from './convo-code-block-view.js';
import { registerConvoStdDocumentProvider } from './convo-std-document-provider.js';
import { ConvoExt } from './ConvoExt.js';
import { registerEditorTransactions } from './editor-transaction.js';
import { registerExtendTemplateCommand } from './extend-template.js';
import { registerFileOpCommands } from './file-op-lib.js';
import { createFoldingProviders } from './folding-provider.js';
import { registerImageCodeLens } from './image-code-lens.js';
import { ConvoDocumentLinkProvider } from './link-provider.js';
import { ConvoMakeExtTree } from './make/ConvoMakeExtTree.js';
import { convoMarkdownPreviewPlugin } from './markdown-preview.js';
import { registerMessageCodeLens } from './message-code-lens.js';
import { OutputTagCodeLensProvider } from './output-tag-code-lens.js';
import { registerProjectConfig } from './project-config.js';
import { registerReasoningFolding } from './reasoning-folding.js';
import { registerImagePasteHandler } from './register-image-paste-handler.js';
import { registerScreenshotCommand } from './screenshot.js';
import { registerStdImportCompletion } from './std-import-autocomplete.js';
import { registerStdImportOverride } from './std-import-override.js';
import { registerTokenEstimate } from './token-estimate.js';
import { registerTypingHandler } from './typing-handler.js';

let client:LanguageClient;


export function activate(context:ExtensionContext){

    const ext=new ConvoExt();

    registerProjectConfig(context,ext);
    registerCodeBlockAppliedState(context,ext);
    registerEditorTransactions(context,ext);
    registerCompletionCommands(context,ext);
    registerTypingHandler(context);
    registerImagePasteHandler(context,ext);
    registerImageCodeLens(context,ext);
    registerScreenshotCommand(context,ext);
    registerCodeBlockTreeMode(context,ext);
    registerConvoCodeBlockView(context,ext);
    registerCodeBlockReview(context,ext);
    registerCodeBlockGoToEnd(context,ext);
    registerFileOpCommands(context,ext);
    registerConvoStdDocumentProvider(context);
    registerExtendTemplateCommand(context,ext);
    registerAnswerQuestionsCommand(context,ext);
    registerTokenEstimate(context,ext);
    registerMessageCodeLens(context,ext);
    registerContinueCommand(context,ext);
    registerStdImportOverride(context,ext);
    registerStdImportCompletion(context,ext);
    registerAtPathProvider(context,ext);
    registerReasoningFolding(context,ext);
    startLsp(context);

    const treeView=window.createTreeView('convoMakeBuild',{
        treeDataProvider:new ConvoMakeExtTree({ext})
    });
    treeView.onDidChangeVisibility(e=>{
        if(e.visible){
            ext.scanMakeCtrlsAsync();
        }
    })
    context.subscriptions.push(languages.registerDocumentLinkProvider(
        'source.convo',
        new ConvoDocumentLinkProvider()
    ));
    context.subscriptions.push(languages.registerCodeLensProvider(
        'source.convo',
        new OutputTagCodeLensProvider()
    ));
    context.subscriptions.push(languages.registerCompletionItemProvider(
        {language:'source.convo',scheme:'file'},
        createConvoPathCompletionProvider(),
        '.',
        '@',
        '/',
        '\\'
    ));

    context.subscriptions.push(...createFoldingProviders());
    return {
        extendMarkdownIt(md:MarkdownIt) {
            return md.use(convoMarkdownPreviewPlugin);
        }
    }
}

export function deactivate():Thenable<void>|undefined {
	if (!client) {
		return undefined;
	}
	return client.stop();
}


const startLsp=(context:ExtensionContext)=>{

	const serverModule=context.asAbsolutePath(
		path.join('lsp','server','out','server.js')
	);

	const serverOptions:ServerOptions={
		run:{module:serverModule,transport:TransportKind.ipc},
		debug:{
			module:serverModule,
			transport:TransportKind.ipc,
		}
	};

	const clientOptions:LanguageClientOptions={
		documentSelector:[{scheme:'file',language:'source.convo'}],
	};

	client=new LanguageClient(
		'convoLanguageServer',
		'Convo Language Server',
		serverOptions,
		clientOptions
	);

	client.start();

}
