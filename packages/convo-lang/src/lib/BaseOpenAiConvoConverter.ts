import { deleteUndefined, getErrorMessage, parseMarkdownImages, zodTypeToJsonScheme } from "@iyio/common";
import { parseJson5 } from '@iyio/json5';
import { convoOpenAiReasoningFormat, convoTags, convoTruncatedFinishReason, createFunctionCallConvoCompletionMessage, createTextConvoCompletionMessage, getLastConvoContentMessage, getNormalizedFlatMessageList } from "./convo-lib.js";
import { ChatCompletionRequest } from "./convo-openai-types.js";
import { ConvoCompletionMessage, ConvoConversationConverter, ConvoModelInfo, ConvoReasoning, FlatConvoConversation, FlatConvoConversationBase } from "./convo-types.js";
import { ChatCompletionMessage, ChatCompletionReasoningDetail } from './open-ai/resources/chat/completions.js';
import { ChatCompletion, ChatCompletionAssistantMessageParam, ChatCompletionContentPart, ChatCompletionMessageParam, ChatCompletionSystemMessageParam, ChatCompletionTool, ChatCompletionUserMessageParam } from './open-ai/resources/chat/index.js';

export interface BaseOpenAiConvoConverterOptions
{
    chatModel?:string;
    visionModel?:string;
    supportedInputTypes?:string[];
    supportedOutputTypes?:string[];
    /**
     * Roles that will map to the user role
     */
    userRoles?:string[];

    /**
     * Roles that will map to the assistant role
     */
    assistantRoles?:string[];

    /**
     * Roles that will map to the system role
     */
    systemRoles?:string[];

    includeModalities?:boolean;

    /**
     * Roles that will map to the function role
     */
    functionRoles?:string[];

    models?:ConvoModelInfo[];

    hasVision?:(modelName:string)=>boolean;

    transformInput?:(input:ChatCompletionRequest,flat:FlatConvoConversationBase)=>ChatCompletionRequest;
    transformOutput?:(output:ChatCompletion,flat:FlatConvoConversationBase)=>ChatCompletion;

    getModelsAsync?:()=>Promise<ConvoModelInfo[]>;

    /**
     * If true reasoning is not sent back to the model as `reasoning_details`
     */
    disableSendReasoning?:boolean;
}

/**
 * A conversation converter for OpenAI like APIs
 */
export class BaseOpenAiConvoConverter implements ConvoConversationConverter<ChatCompletionRequest,ChatCompletion>
{

    public readonly supportedInputTypes:string[];

    public readonly supportedOutputTypes:string[];

    public readonly userRoles:string[];
    public readonly assistantRoles:string[];
    public readonly systemRoles:string[];
    public readonly functionRoles:string[];
    public readonly chatModel?:string;
    public readonly visionModel?:string;
    public models?:ConvoModelInfo[];
    public readonly includeModalities?:boolean;
    public readonly hasVision?:(modelName:string)=>boolean;
    public readonly disableSendReasoning:boolean;

    public readonly transformInput?:(input:ChatCompletionRequest,flat:FlatConvoConversationBase)=>ChatCompletionRequest;
    public readonly transformOutput?:(output:ChatCompletion,flat:FlatConvoConversationBase)=>ChatCompletion;
    private readonly _getModelsAsync?:()=>Promise<ConvoModelInfo[]>;


    public constructor({
        chatModel,
        visionModel,
        supportedInputTypes,
        supportedOutputTypes,
        userRoles,
        assistantRoles,
        systemRoles,
        functionRoles,
        models,
        hasVision,
        transformInput,
        transformOutput,
        includeModalities,
        getModelsAsync,
        disableSendReasoning=false,
    }:BaseOpenAiConvoConverterOptions){
        this.chatModel=chatModel;
        this.visionModel=visionModel;
        this.supportedInputTypes=supportedInputTypes?[...supportedInputTypes]:[];
        Object.freeze(this.supportedInputTypes);
        this.supportedOutputTypes=supportedOutputTypes?[...supportedOutputTypes]:[];
        Object.freeze(this.supportedOutputTypes);
        this.userRoles=userRoles?[...userRoles]:['user'];
        Object.freeze(this.userRoles);
        this.assistantRoles=assistantRoles?[...assistantRoles]:['assistant'];
        Object.freeze(this.assistantRoles);
        this.systemRoles=systemRoles?[...systemRoles]:['system'];
        Object.freeze(this.systemRoles);
        this.functionRoles=functionRoles?[...functionRoles]:['function'];
        Object.freeze(this.functionRoles);
        this.models=models?[...models]:undefined;
        this.hasVision=hasVision;
        this.transformInput=transformInput;
        this.transformOutput=transformOutput;
        this.includeModalities=includeModalities;
        this._getModelsAsync=getModelsAsync;
        this.disableSendReasoning=disableSendReasoning;


    }

    public async getModelsAsync(){
        if(this.models){
            return [...this.models];
        }
        if(this._getModelsAsync){
            const m=await this._getModelsAsync();
            this.models=m;
            return m;

        }
        return [];
    }

    public async convertOutputToConvoAsync(
        output:ChatCompletion,
        outputType:string,
        input:ChatCompletionRequest,
        inputType:string,
        flat:FlatConvoConversation):Promise<ConvoCompletionMessage[]>
    {
        if(this.transformOutput){
            output=this.transformOutput(output,flat);
        }
        const msg=output.choices[0];
        if(!msg){
            return []
        }

        const defaults:ConvoCompletionMessage={
            reasoning:getMessageReasoning(msg.message),
            finishReason:msg.finish_reason==='length'?convoTruncatedFinishReason:undefined,
        };

        let params:Record<string,any>|undefined;
        let callError:string|undefined;;

        const tool=msg.message.tool_calls?.find(t=>t.function);
        const toolFn=tool?.function;
        let fnName:string|undefined=undefined;
        const toolId=(tool && toolFn)?tool.id:undefined;
        if(toolFn){
            try{
                fnName=toolFn.name;
                params=parseJson5(toolFn.arguments??'{}');
            }catch(ex){
                callError=
                    `Unable to parse arguments for ${toolFn.name} - ${getErrorMessage(ex)}\n${toolFn.arguments}`
            }
        }

        const usageDetails=getUsageDetails(output.usage);
        let outputModel=output.model;
        const models=await this.getModelsAsync();
        if(!models.some(m=>m.name===outputModel) && flat.model && models.some(m=>m.name===flat.model?.name)){
            outputModel=flat.model.name;
        }

        if(fnName){
            if(callError){
                return [createTextConvoCompletionMessage({
                    flat,
                    role:msg.message.role,
                    content:callError,
                    model:outputModel,
                    models,
                    inputTokens:output.usage?.prompt_tokens,
                    outputTokens:output.usage?.completion_tokens,...usageDetails,
                    defaults,
                })];
            }
            return [createFunctionCallConvoCompletionMessage({
                flat,
                callFn:fnName,
                callParams:params,
                toolId,
                model:outputModel,
                models,
                inputTokens:output.usage?.prompt_tokens,
                outputTokens:output.usage?.completion_tokens,...usageDetails,
                streamingId:flat.enableStreaming?output.id:undefined,
                defaults,
            })];
        }else{
            let content=msg.message.content;
            let vision=false;
            if(msg.message.images?.length){
                const urls=msg.message.images.filter(i=>i?.image_url?.url && i?.type==='image_url').map(i=>`![image](${i.image_url.url})`);
                if(urls.length){
                    content+='\n\n'+urls.join('\n\n');
                    vision=true;
                }
            }
            return [createTextConvoCompletionMessage({
                flat,
                role:msg.message.role,
                content,
                model:outputModel,
                models,
                inputTokens:output.usage?.prompt_tokens,
                outputTokens:output.usage?.completion_tokens,...usageDetails,
                tags:vision?{[convoTags.vision]:''}:undefined,
                streamingId:flat.enableStreaming?output.id:undefined,
                defaults,
            })];
        }
    }

    public async convertConvoToInputAsync(flat:FlatConvoConversation,inputType:string):Promise<ChatCompletionRequest>{

        const messages=getNormalizedFlatMessageList(flat);

        let visionCapable=flat.capabilities?.includes('vision');
        const lastContentMessage=getLastConvoContentMessage(messages);

        const model=flat?.responseModel??(visionCapable?this.visionModel:this.chatModel);
        if(!model){
            throw new Error('Chat AI model not defined');
        }

        const info=(await this.getModelsAsync())?.find(m=>m.name===model);
        if(info && info.inputCapabilities?.includes('image') || this.hasVision?.(model)){
            visionCapable=true;
        }

        const oMsgs:ChatCompletionMessageParam[]=[];
        const oFns:ChatCompletionTool[]=[];
        for(const m of messages){
            if(m.fn){
                oFns.push({
                    type:"function",
                    function:deleteUndefined({
                        name:m.fn.name,
                        description:m.fn.description,
                        parameters:(m._fnParams??(m.fnParams?(zodTypeToJsonScheme(m.fnParams)??{}):{})) as Record<string,any>
                    })
                })
            }else if(m.content!==undefined){
                let content:string|Array<ChatCompletionContentPart>;
                const vc=(visionCapable || m.vision) && m.vision!==false && m.role!=='system';
                if(vc){
                    const items=parseMarkdownImages(m.content??'',{requireImgProtocol:true});
                    if(items.length===1 && (typeof items[0]?.text === 'string')){
                        content=items[0]?.text??'';
                    }else{
                        let hasImg=false;
                        content=items.map<ChatCompletionContentPart>(i=>{
                            if(i.image){
                                if(i.image.url.startsWith('data:')){
                                    hasImg=true;
                                    return {
                                        type:'image_url',
                                        image_url:{url:i.image.url}
                                    }
                                }else{
                                    return {
                                        type:'text',
                                        text:i.text??''
                                    }
                                }
                            }else{
                                return {
                                    type:'text',
                                    text:i.text??''
                                }
                            }
                        });
                        if(!hasImg){
                            content=m.content??'';
                        }
                    }
                }else{
                    content=m.content??'';
                }
                const reasoningDetails=this.assistantRoles.includes(m.role)?this.getSendableReasoningDetails(m.reasoning):undefined;
                const converted:ChatCompletionUserMessageParam|ChatCompletionAssistantMessageParam|ChatCompletionSystemMessageParam={
                    role:this.isKnownRole(m.role)?m.role:'user',
                    content,
                    reasoning_details:reasoningDetails,
                }
                if(m.cacheBreakpoint){
                    (converted as any).prompt_cache_options={mode:'explicit'}
                }
                oMsgs.push(deleteUndefined(converted))
            }else if(m.called){
                const toolId=m.tags?.['toolId']??m.called.name;
                oMsgs.push(deleteUndefined({
                    role:'assistant',
                    content:null,
                    tool_calls:[{
                        id:toolId,
                        type:'function',
                        function:{
                            name:m.called.name,
                            arguments:JSON.stringify(m.calledParams),
                        }
                    }],
                    reasoning_details:this.getSendableReasoningDetails(m.reasoning),
                } satisfies ChatCompletionAssistantMessageParam))
                oMsgs.push({
                    role:'tool',
                    tool_call_id:toolId,
                    content:m.calledReturn===undefined?'function-called':JSON.stringify(m.calledReturn),
                })
            }
        }

        const jsonMode=lastContentMessage?.responseFormat==='json';

        const cParams:ChatCompletionRequest={
            model,
            response_format:jsonMode?{type:'json_object'}:undefined,
            stream:flat.enableStreaming,
            stream_options:flat.enableStreaming?{
                include_usage:true,
            }:undefined,
            messages:oMsgs,
            tools:oFns?.length?oFns:undefined,
            user:flat?.userId,
            tool_choice:flat.toolChoice?(
                (typeof flat.toolChoice === 'string')?
                flat.toolChoice:{type:"function","function":flat.toolChoice}
            ):undefined,
        };

        if(this.includeModalities && flat.model?.outputCapabilities?.length){
            cParams.modalities=flat.model.outputCapabilities as any;
        }

        if(flat.sessionId){
            cParams.session_id=flat.sessionId;
        }

        if(flat.temperature!==undefined){
            cParams.temperature=flat.temperature;
        }

        if(flat.topP!==undefined){
            cParams.top_p=flat.topP;
        }
        if(flat.frequencyPenalty!==undefined){
            cParams.frequency_penalty=flat.frequencyPenalty;
        }
        if(flat.presencePenalty!==undefined){
            cParams.presence_penalty=flat.presencePenalty;
        }
        if(flat.logprobs!==undefined){
            cParams.logprobs=flat.logprobs;
        }
        if(flat.reasoningEffort!==undefined){
            cParams.reasoning_effort=(
                flat.reasoningEffort==='min'?
                'minimal'
                :flat.reasoningEffort==='md'?
                    'medium'
                :
                    flat.reasoningEffort
            );
        }
        if(flat.seed!==undefined){
            cParams.seed=flat.seed;
        }
        if(flat.serviceTier!==undefined && (
            flat.serviceTier==='auto' ||
            flat.serviceTier==='flex' ||
            flat.serviceTier==='priority' ||
            flat.serviceTier=='default'
        )){
            cParams.service_tier=flat.serviceTier;
        }
        if(flat.topLogprobs!==undefined){
            cParams.top_logprobs=flat.topLogprobs;
        }
        if(flat.maxTokens!==undefined){
            cParams.max_completion_tokens=flat.maxTokens;
        }
        if(flat.responseVerbosity!==undefined){
            cParams.verbosity=flat.responseVerbosity==='md'?'medium':flat.responseVerbosity;
        }
        if(flat.logitBias!==undefined){
            cParams.logit_bias=flat.logitBias;
        }

        if(flat.modelParams){
            for(const e in flat.modelParams){
                (cParams as any)[e]=flat.modelParams[e];
            }
        }

        if(this.transformInput){
            return this.transformInput(cParams,flat);
        }else{
            return cParams;
        }
    }

    /**
     * Returns the signed and encrypted reasoning details that can be sent back to the model
     */
    private getSendableReasoningDetails(reasoning:ConvoReasoning|undefined):ChatCompletionReasoningDetail[]|undefined{
        if(this.disableSendReasoning || reasoning?.format!==convoOpenAiReasoningFormat){
            return undefined;
        }
        const details=(reasoning.details as ChatCompletionReasoningDetail[]|undefined)?.filter(d=>d.signature || d.type==='reasoning.encrypted');
        return details?.length?details:undefined;
    }

    private isKnownRole(role:string){
        return (
            this.userRoles.includes(role) ||
            this.assistantRoles.includes(role) ||
            this.systemRoles.includes(role) ||
            this.functionRoles.includes(role)
        )
    }
}

/**
 * Returns the reasoning of a completion message. If no reasoning text is returned the text of the
 * reasoning details is used.
 */
const getMessageReasoning=(message:ChatCompletionMessage):ConvoReasoning|undefined=>{
    const details=message.reasoning_details?.length?message.reasoning_details:undefined;
    const text=message.reasoning||details?.map(d=>d.text??d.summary??'').filter(t=>t).join('\n\n')||undefined;
    return (text || details)?{text,details,format:convoOpenAiReasoningFormat}:undefined;
}

/**
 * Returns the cache read and write token counts and the provider cost of a completion. Values not
 * reported by the provider are undefined. When the provider returns a cost it is used as the
 * token price instead of calculating the price from model info.
 */
const getUsageDetails=(usage:ChatCompletion['usage']):{cacheReadTokens?:number,cacheWriteTokens?:number,tokenPrice?:number}=>({
    cacheReadTokens:usage?.prompt_tokens_details?.cached_tokens,
    cacheWriteTokens:usage?.prompt_tokens_details?.cache_write_tokens,
    tokenPrice:(typeof usage?.cost === 'number')?usage.cost:undefined,
});
