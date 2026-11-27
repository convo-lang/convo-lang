import { ConvoMessage, convoRoles, parseConvoCode } from '@convo-lang/convo-lang';
import { CodeLens, CodeLensProvider, Disposable, EventEmitter, ExtensionContext, Range, TextDocument, languages, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { getQuestionNumbers } from './answer-questions.js';
import { getImportTokenEstimateLenses, getTotalTokenEstimateCommand, tokenEstimateChangeEmitter } from './token-estimate.js';

const showConfigKey='showMessageCodeLens';

/**
 * Registers a code lens provider that adds Complete, Convert, Flatten, Estimate Tokens and Answer
 * Questions buttons above the last user message of a conversation. Token estimates of the
 * conversation and its imports are displayed after `convo.estimate-tokens` has run. The total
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
        const user=findLast(messages,m=>m.role===convoRoles.user);
        if(user?.s===undefined){
            return lenses;
        }

        const line=document.positionAt(getRoleIndex(text,user.s)).line;
        const range=new Range(line,0,line,0);
        const add=(title:string,command:string,...args:any[])=>{
            lenses.push(new CodeLens(range,{title,command,arguments:args}));
        };

        if(showButtons){
            add('Complete','convo.complete');
            add('Convert','convo.convert');
            add('Flatten','convo.text');
            add('Estimate Tokens','convo.estimate-tokens',document.uri);
            const assistant=findLast(messages,m=>m.role===convoRoles.assistant);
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

/**
 * Returns the index of the `>` character starting the message at the given index
 */
const getRoleIndex=(text:string,index:number):number=>{
    if(text[index]==='>'){
        return index;
    }
    const reg=/((\n|^)[ \t]*)>/g;
    reg.lastIndex=index;
    const match=reg.exec(text);
    return match?match.index+(match[1]?.length??0):index;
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
