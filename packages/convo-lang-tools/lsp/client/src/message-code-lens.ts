import { ConvoMessage, convoRoles, convoTags, convoTruncatedFinishReason, getConvoTag, parseConvoCode } from '@convo-lang/convo-lang';
import { CodeLens, CodeLensProvider, Disposable, EventEmitter, ExtensionContext, Range, TextDocument, languages, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { getQuestionNumbers } from './answer-questions.js';
import { getImportTokenEstimateLenses, getTotalTokenEstimateCommand, tokenEstimateChangeEmitter } from './token-estimate.js';
import { getRoleIndex } from './util.js';

const showConfigKey='showMessageCodeLens';

/**
 * Registers a code lens provider that adds Complete, Continue, Convert, Flatten, Estimate Tokens
 * and Answer Questions buttons above the last message of a conversation, of any role. Continue is
 * only shown when the last assistant message was cut off by the output limit. Token estimates of
 * the conversation and its imports are displayed after `convo.estimate-tokens` has run. The total
 * estimate is displayed after the buttons.
 */
export const registerMessageCodeLens=(context:ExtensionContext,ext:ConvoExt)=>{
    const provider=new MessageCodeLensProvider();
    context.subscriptions.push(
        provider,
        languages.registerCodeLensProvider('source.convo',provider),
        tokenEstimateChangeEmitter.event(()=>provider.refresh()),
        workspace.onDidChangeConfiguration(e=>{
            if(e.affectsConfiguration(`convo.${showConfigKey}`)){
                provider.refresh();
            }
        }),
    );
}

class MessageCodeLensProvider implements CodeLensProvider, Disposable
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

    public provideCodeLenses(document:TextDocument):CodeLens[]
    {
        const lenses=getImportTokenEstimateLenses(document);
        const showButtons=workspace.getConfiguration('convo').get<boolean>(showConfigKey,true);
        const total=getTotalTokenEstimateCommand(document);
        if(!showButtons && !total){
            return lenses;
        }

        const text=document.getText();
        const messages=parseConvoCode(text).result??[];
        const last=findLast(messages,m=>m.s!==undefined);
        if(last?.s===undefined){
            return lenses;
        }

        const line=document.positionAt(getRoleIndex(text,last.s)).line;
        const range=new Range(line,0,line,0);
        const add=(title:string,command:string,...args:any[])=>{
            lenses.push(new CodeLens(range,{title,command,arguments:args}));
        };

        if(showButtons){
            const assistant=findLast(messages,m=>m.role===convoRoles.assistant);
            add('Complete','convo.complete');
            if(getConvoTag(assistant?.tags,convoTags.finishReason)?.value===convoTruncatedFinishReason){
                add('Continue','convo.continue',document.uri);
            }
            add('Convert','convo.convert');
            add('Flatten','convo.text');
            add('Estimate Tokens','convo.estimate-tokens',document.uri);
            if(assistant && getQuestionNumbers(assistant.content??'').length){
                add('Answer Questions','convo.answer-questions-split');
            }
        }

        if(total){
            lenses.push(new CodeLens(range,total));
        }

        return lenses;
    }
}


const findLast=(messages:ConvoMessage[],test:(m:ConvoMessage)=>boolean):ConvoMessage|undefined=>{
    for(let i=messages.length-1;i>=0;i--){
        const m=messages[i];
        if(m && test(m)){
            return m;
        }
    }
    return undefined;
}
