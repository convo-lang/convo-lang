import { ContentBlock, ConversationRole, ConverseCommandInput, ConverseCommandOutput, Message, SystemContentBlock, Tool, ToolChoice } from "@aws-sdk/client-bedrock-runtime";
import { ConvoCompletionMessage, ConvoConversationConverter, ConvoReasoning, FlatConvoConversation, FlatConvoConversationBase, convoAnyModelName, convoTruncatedFinishReason, createFunctionCallConvoCompletionMessage, createTextConvoCompletionMessage, getLastConvoContentMessage, getNormalizedFlatMessageList } from "@convo-lang/convo-lang";
import { deleteUndefined, log, parseMarkdownImages, uuid, zodTypeToJsonScheme } from "@iyio/common";
import { parseJson5 } from "@iyio/json5";
import { convoBedrockInputType, convoBedrockOutputType, defaultBedrockModel } from "./bedrock-lib.js";
import { bedrockModels } from "./bedrock-models.js";


interface FormatOptions
{
    callReturnValuesAsObject?:boolean;
}

/**
 * A Bedrock reasoning block stored in the `reasoningDetails` tag. Redacted content is base64 encoded.
 */
interface BedrockReasoningDetail
{
    text?:string;
    signature?:string;
    redactedContent?:string;
}

/**
 * Format of reasoning details created from Bedrock reasoning content blocks
 */
const bedrockReasoningFormat='bedrock-reasoning-content';

export interface BedrockConvoConverterOptions
{
    supportedInputTypes?:string[];
    supportedOutputTypes?:string[];
}

const functionCallReg=/^\s*\{"type":\s*"function",\s*"name":\s*"(\w+)"/

/**
 * A conversation converter for OpenAI like APIs
 */
export class BedrockConvoConverter implements ConvoConversationConverter<ConverseCommandInput,ConverseCommandOutput>
{

    public readonly supportedInputTypes:string[];

    public readonly supportedOutputTypes:string[];

    private readonly formatOptions:FormatOptions={
        callReturnValuesAsObject:true
    }

    public constructor({
        supportedInputTypes=[convoBedrockInputType],
        supportedOutputTypes=[convoBedrockOutputType],
    }:BedrockConvoConverterOptions={}){
        this.supportedInputTypes=supportedInputTypes?[...supportedInputTypes]:[];
        Object.freeze(this.supportedInputTypes);
        this.supportedOutputTypes=supportedOutputTypes?[...supportedOutputTypes]:[];
        Object.freeze(this.supportedOutputTypes);
    }

    public async convertOutputToConvoAsync(
        output:ConverseCommandOutput,
        outputType:string,
        input:ConverseCommandInput,
        inputType:string,
        flat:FlatConvoConversation):Promise<ConvoCompletionMessage[]>
    {

        flat.debug?.('Bedrock response',output);
        const msg=output.output?.message;
        const finishReason=output.stopReason==='max_tokens'?convoTruncatedFinishReason:undefined;
        const reasoning=getBedrockReasoning(msg?.content);
        if(!msg?.content && !finishReason){
            return []
        }

        const out:ConvoCompletionMessage[]=[];

        for(const block of msg?.content??[]){

            if(block.toolUse?.name){
                out.push(createFunctionCallConvoCompletionMessage({
                    flat,
                    callFn:block.toolUse.name,
                    callParams:(block.toolUse.input??{}) as Record<string,any>,
                    toolId:block.toolUse.toolUseId??uuid(),
                    model:input.modelId??convoAnyModelName,
                    models:bedrockModels,
                    inputTokens:output.usage?.inputTokens,
                    outputTokens:output.usage?.outputTokens,
                }))
            }else if(block.text!==undefined){
                const fnName=functionCallReg.exec(block.text)?.[1];
                if(fnName){
                    const callResult=this.createCallReturnUsingJsonText(fnName,block.text,input,output,flat);
                    if(callResult){
                        out.push(...callResult);
                        continue;
                    }
                }
                out.push(createTextConvoCompletionMessage({
                    flat,
                    role:msg?.role??'assistant',
                    content:block.text,
                    model:input.modelId??convoAnyModelName,
                    models:bedrockModels,
                    inputTokens:output.usage?.inputTokens,
                    outputTokens:output.usage?.outputTokens,
                }))
            }

        }

        if(!out.length && (finishReason || reasoning)){
            out.push(createTextConvoCompletionMessage({
                flat,
                role:'assistant',
                content:undefined,
                model:input.modelId??convoAnyModelName,
                models:bedrockModels,
                inputTokens:output.usage?.inputTokens,
                outputTokens:output.usage?.outputTokens,
            }));
        }

        const first=out[0];
        if(first && reasoning){
            first.reasoning=reasoning;
        }
        const last=out[out.length-1];
        if(last && finishReason){
            last.finishReason=finishReason;
        }

        return out;
    }

    private formatCallReturnValue(value:any){
        const {callReturnValuesAsObject}=this.formatOptions;
        if(!callReturnValuesAsObject){
            return value;
        }

        if(value && (typeof value === 'object')){
            return value;
        }

        return {value}

    }

    private createCallReturnUsingJsonText(
        name:string,
        jsonText:string,
        input:ConverseCommandInput,
        output:ConverseCommandOutput,
        flat:FlatConvoConversation,
    ):ConvoCompletionMessage[]|undefined{
        try{
            const callJson=parseJson5(jsonText);
            const params=callJson?.parameters;
            const tool=input.toolConfig?.tools?.find(t=>t.toolSpec?.name===name);
            if(!tool || !params){
                return undefined;
            }
            return [createFunctionCallConvoCompletionMessage({
                flat,
                callFn:name,
                callParams:params,
                toolId:uuid(),
                model:input.modelId??convoAnyModelName,
                models:bedrockModels,
                inputTokens:output.usage?.inputTokens,
                outputTokens:output.usage?.outputTokens,
            })]
        }catch(ex){
            log.warn('createCallReturnUsingJsonText failed',ex);
            return undefined;
        }
    }

    public async convertConvoToInputAsync(flat:FlatConvoConversationBase,inputType:string):Promise<ConverseCommandInput>{

        const messages=getNormalizedFlatMessageList(flat,{
            mergeSystemMessages:true,
        });

        const visionCapable=flat.capabilities?.includes('vision');

        const lastContentMessage=getLastConvoContentMessage(messages);
        const jsonMode=lastContentMessage?.responseFormat==='json';

        const model=flat.responseModel??defaultBedrockModel;

        const oMsgs:Message[]=[];
        const systemMessages:SystemContentBlock[]=[];
        let tools:Tool[]|undefined;
        let toolChoice:ToolChoice|false|undefined=(typeof flat.toolChoice === 'string'?
            (
                flat.toolChoice==='auto'?
                    {auto:{}}
                :flat.toolChoice==='none'?
                    false
                :flat.toolChoice==='required'?
                    {any:{}}
                :
                    false
            )
        :flat.toolChoice?.name?
            {tool:{name:flat.toolChoice?.name}}
        :
            {auto:{}}
        )

        for(const m of messages){
            if(m.fn){
                if(!tools){
                    tools=[];
                }
                tools.push({toolSpec:deleteUndefined({
                    name:m.fn.name,
                    description:m.fn.description,
                    inputSchema:{json:(m._fnParams??(m.fnParams?(zodTypeToJsonScheme(m.fnParams)??{}):{})) as Record<string,any>}
                })})
            }else if(m.content!==undefined){
                const content:ContentBlock[]=[];
                const vc=(visionCapable || m.vision) && m.vision!==false && m.role!=='system';
                if(vc){
                    const items=parseMarkdownImages(m.content??'',{requireImgProtocol:true});
                    for(const item of items){

                        if(item.image){
                            // content.push({image:{
                            //     source:{
                            //         bytes:[] // todo - decode base64 encoded uri
                            //     }
                            // }});
                        }else{
                            content.push({text:item.text??''})
                        }

                    }
                }else{
                    content.push({text:m.content??''});
                }
                if(m.role==='system'){
                    systemMessages.push({
                        text:content.map(c=>c.text??'').join(' ')
                    })
                }else{
                    oMsgs.push(({
                        role:(this.isKnownRole(m.role)?m.role:'user') as ConversationRole,
                        content:m.role==='assistant'?[...getBedrockReasoningBlocks(m.reasoning),...content]:content,
                    }))
                }
            }else if(m.called){
                const toolId=m.tags?.['toolId']??m.called.name;
                oMsgs.push({
                    role:'assistant',
                    content:[
                        ...getBedrockReasoningBlocks(m.reasoning),
                        {
                            toolUse:{
                                toolUseId:toolId,
                                name:m.called.name,
                                input:m.calledParams
                            }
                        }
                    ]
                })
                oMsgs.push({
                    role:'user',
                    content:[{
                        toolResult:{
                            toolUseId:toolId,
                            content:[{
                                json:m.calledReturn===undefined?{"message":"function-called"}:this.formatCallReturnValue(m.calledReturn)
                            }],
                        }
                    }]
                })
            }
        }


        const input:ConverseCommandInput={
            modelId:model,
            toolConfig:(toolChoice===false || !tools?.length)?undefined:{
                tools,
                toolChoice
            },
            messages:oMsgs,
            system:systemMessages,
            inferenceConfig:deleteUndefined({
                topP:flat.topP,
                temperature:flat.temperature,
                maxTokens:flat.maxTokens
            }),
            ...flat.modelParams,
        };

        flat.debug?.('convo > ConverseCommandInput',input);


        return input;
    }

    private isKnownRole(role:string){
        const r=role as ConversationRole;
        return r==='assistant' || r==='user';
    }
}

/**
 * Returns the reasoning of the reasoning content blocks of a Bedrock message
 */
const getBedrockReasoning=(content:ContentBlock[]|undefined):ConvoReasoning|undefined=>{
    const details:BedrockReasoningDetail[]=[];
    for(const block of content??[]){
        const r=block.reasoningContent;
        if(r?.reasoningText){
            details.push({text:r.reasoningText.text,signature:r.reasoningText.signature});
        }else if(r?.redactedContent){
            details.push({redactedContent:Buffer.from(r.redactedContent).toString('base64')});
        }
    }
    if(!details.length){
        return undefined;
    }
    return {
        text:details.map(d=>d.text).filter(t=>t).join('\n\n')||undefined,
        details,
        format:bedrockReasoningFormat,
    };
}

/**
 * Converts the signed and redacted reasoning of a message back into reasoning content blocks
 */
const getBedrockReasoningBlocks=(reasoning:ConvoReasoning|undefined):ContentBlock[]=>{
    if(reasoning?.format!==bedrockReasoningFormat || !reasoning.details){
        return [];
    }
    return (reasoning.details as BedrockReasoningDetail[])
        .filter(d=>d.redactedContent || d.signature)
        .map(d=>({reasoningContent:(
            d.redactedContent?
                {redactedContent:Buffer.from(d.redactedContent,'base64')}
            :
                {reasoningText:{text:d.text??'',signature:d.signature}}
        )} as ContentBlock));
}
