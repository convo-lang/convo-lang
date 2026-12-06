import { deleteUndefined, parseMarkdownImages, zodTypeToJsonScheme } from "@iyio/common";
import { convoTruncatedFinishReason, createFunctionCallConvoCompletionMessage, createTextConvoCompletionMessage, getNormalizedFlatMessageList, unknownConvoTokenPrice } from "../convo-lib.js";
import { ConvoCompletionMessage, ConvoConversationConverter, ConvoModelInfo, ConvoReasoning, ConvoTokenUsage, ConvoToolChoice, FlatConvoConversation, FlatConvoMessage } from "../convo-types.js";
import { AnthropicCacheable, AnthropicContentBlock, AnthropicImageSource, AnthropicMessage, AnthropicMessagesRequest, AnthropicMessagesResponse, AnthropicRedactedThinkingBlock, AnthropicRole, AnthropicTextBlock, AnthropicThinkingBlock, AnthropicTool, AnthropicToolChoice, AnthropicToolResultBlock, AnthropicToolUseBlock, AnthropicUsage, anthropicCacheReadPriceMultiplier, anthropicCacheWritePriceMultiplier, anthropicImageMediaTypes, anthropicMaxCacheBreakpoints, anthropicMinThinkingBudget, anthropicThinkingBudgets, convoAnthropicInputType, convoAnthropicOutputType, convoAnthropicReasoningFormat, defaultAnthropicMaxTokens, isAnthropicServiceTier } from "./anthropic-lib.js";
import { anthropicModelSupportsThinking } from "./anthropic-models.js";

export interface AnthropicConvoConverterOptions
{
    chatModel?:string;
    visionModel?:string;
    supportedInputTypes?:string[];
    supportedOutputTypes?:string[];

    /**
     * Roles that will map to the assistant role. All other non-system roles map to the user role.
     */
    assistantRoles?:string[];

    /**
     * Roles that will be added to the system prompt
     */
    systemRoles?:string[];

    models?:ConvoModelInfo[];

    /**
     * Max output tokens used when the conversation does not define max tokens
     * @default 8192
     */
    defaultMaxTokens?:number;

    /**
     * If true reasoning is not sent back to the model as thinking blocks
     */
    disableSendReasoning?:boolean;
}

/**
 * Converts conversations to and from the Anthropic Messages API format
 */
export class AnthropicConvoConverter implements ConvoConversationConverter<AnthropicMessagesRequest,AnthropicMessagesResponse>
{
    public readonly supportedInputTypes:string[];
    public readonly supportedOutputTypes:string[];
    public readonly assistantRoles:string[];
    public readonly systemRoles:string[];
    public readonly chatModel?:string;
    public readonly visionModel?:string;
    public readonly models:ConvoModelInfo[];
    public readonly defaultMaxTokens:number;
    public readonly disableSendReasoning:boolean;

    public constructor({
        chatModel,
        visionModel,
        supportedInputTypes=[convoAnthropicInputType],
        supportedOutputTypes=[convoAnthropicOutputType],
        assistantRoles=['assistant'],
        systemRoles=['system'],
        models=[],
        defaultMaxTokens=defaultAnthropicMaxTokens,
        disableSendReasoning=false,
    }:AnthropicConvoConverterOptions={}){
        this.chatModel=chatModel;
        this.visionModel=visionModel;
        this.supportedInputTypes=[...supportedInputTypes];
        Object.freeze(this.supportedInputTypes);
        this.supportedOutputTypes=[...supportedOutputTypes];
        Object.freeze(this.supportedOutputTypes);
        this.assistantRoles=[...assistantRoles];
        Object.freeze(this.assistantRoles);
        this.systemRoles=[...systemRoles];
        Object.freeze(this.systemRoles);
        this.models=[...models];
        this.defaultMaxTokens=defaultMaxTokens;
        this.disableSendReasoning=disableSendReasoning;
    }

    public async getModelsAsync(){
        return [...this.models];
    }

    public async convertConvoToInputAsync(flat:FlatConvoConversation,inputType:string):Promise<AnthropicMessagesRequest>{

        const visionCapable=flat.capabilities?.includes('vision');
        const model=flat.responseModel??((visionCapable && this.visionModel) || this.chatModel);
        if(!model){
            throw new Error('Anthropic chat model not defined');
        }

        const effortBudget=this.getEffortThinkingBudget(flat,model);
        const maxTokens=flat.maxTokens??(this.defaultMaxTokens+(effortBudget??0));
        let thinkingBudget=effortBudget===undefined?undefined:Math.min(effortBudget,maxTokens-1);
        if(thinkingBudget!==undefined && thinkingBudget<anthropicMinThinkingBudget){
            thinkingBudget=undefined;
        }

        const system:AnthropicTextBlock[]=[];
        const tools:AnthropicTool[]=[];
        const messages:AnthropicMessage[]=[];

        let cacheCount=0;
        const cache=(block:AnthropicCacheable|undefined)=>{
            if(!block || block.cache_control || cacheCount>=anthropicMaxCacheBreakpoints){
                return;
            }
            block.cache_control={type:'ephemeral'};
            cacheCount++;
        }

        for(const m of getNormalizedFlatMessageList(flat)){
            if(m.fn){
                tools.push(deleteUndefined({
                    name:m.fn.name,
                    description:m.fn.description,
                    input_schema:getInputSchema(m),
                }));
            }else if(m.called){
                const id=(m.tags?.['toolId']||m.called.name).replace(invalidToolIdReg,'_');
                const toolUse:AnthropicToolUseBlock={
                    type:'tool_use',
                    id,
                    name:m.called.name,
                    input:toInputObject(m.calledParams),
                };
                const result:AnthropicToolResultBlock={
                    type:'tool_result',
                    tool_use_id:id,
                    content:m.calledReturn===undefined?'function-called':JSON.stringify(m.calledReturn),
                };
                if(m.cacheBreakpoint){
                    cache(result);
                }
                const thinking=this.getThinkingBlocks(m.reasoning);
                const last=messages[messages.length-1];
                const prev=messages[messages.length-2];
                if(!thinking.length && prev?.role==='assistant' && last?.role==='user' && last.content.every(c=>c.type==='tool_result')){
                    // consecutive calls are merged into a single tool use turn
                    prev.content.push(toolUse);
                    last.content.push(result);
                }else{
                    pushMessage(messages,'assistant',[...thinking,toolUse]);
                    pushMessage(messages,'user',[result]);
                }
            }else if(m.content!==undefined){
                if(this.systemRoles.includes(m.role)){
                    if(m.content.trim()){
                        const block:AnthropicTextBlock={type:'text',text:m.content};
                        system.push(block);
                        if(m.cacheBreakpoint){
                            cache(block);
                        }
                    }
                    continue;
                }
                const isAssistant=this.assistantRoles.includes(m.role);
                const content=getContentBlocks(m.content,!isAssistant && m.vision!==false);
                if(!content.length){
                    continue;
                }
                if(m.cacheBreakpoint){
                    cache(getLastCacheableBlock(content));
                }
                pushMessage(
                    messages,
                    isAssistant?'assistant':'user',
                    isAssistant?[...this.getThinkingBlocks(m.reasoning),...content]:content
                );
            }
        }

        if(messages[0]?.role!=='user'){
            messages.unshift({role:'user',content:[{type:'text',text:defaultFirstUserMessage}]});
        }

        // final assistant content can not end with whitespace
        const lastMsg=messages[messages.length-1];
        const lastBlock=lastMsg?.content[lastMsg.content.length-1];
        if(lastMsg?.role==='assistant' && lastBlock?.type==='text'){
            lastBlock.text=lastBlock.text.trimEnd();
        }

        // when thinking is enabled the last tool use turn must start with a thinking block
        if(thinkingBudget!==undefined && !isLastToolTurnThinking(messages)){
            thinkingBudget=undefined;
        }
        if(thinkingBudget===undefined){
            for(const msg of messages){
                msg.content=msg.content.filter(c=>!isThinkingBlock(c));
            }
        }

        if(flat.cacheBehaviors?.some(b=>!b.model || b.model===model)){
            cache(tools[tools.length-1]);
            cache(system[system.length-1]);
            cache(lastMsg && getLastCacheableBlock(lastMsg.content));
        }

        const request:AnthropicMessagesRequest={
            model,
            max_tokens:maxTokens,
            messages,
            system:system.length?system:undefined,
            tools:tools.length?tools:undefined,
            tool_choice:tools.length?toAnthropicToolChoice(flat.toolChoice):undefined,
            thinking:thinkingBudget===undefined?undefined:{type:'enabled',budget_tokens:thinkingBudget},
            stream:flat.enableStreaming?true:undefined,
            metadata:flat.userId?{user_id:flat.userId}:undefined,
            service_tier:isAnthropicServiceTier(flat.serviceTier)?flat.serviceTier:undefined,
        };

        // temperature and top_p can not be used together on newer models or with thinking
        if(thinkingBudget===undefined){
            if(flat.temperature!==undefined){
                request.temperature=flat.temperature;
            }else if(flat.topP!==undefined){
                request.top_p=flat.topP;
            }
        }

        if(flat.modelParams){
            for(const e in flat.modelParams){
                (request as any)[e]=flat.modelParams[e];
            }
        }

        return deleteUndefined(request);
    }

    public async convertOutputToConvoAsync(
        output:AnthropicMessagesResponse,
        outputType:string,
        input:AnthropicMessagesRequest,
        inputType:string,
        flat:FlatConvoConversation
    ):Promise<ConvoCompletionMessage[]>{

        const blocks=(output.content??[]).filter(b=>b);
        if(!blocks.length){
            return [];
        }

        const truncated=output.stop_reason==='max_tokens';
        const thinking=blocks.filter(isThinkingBlock);
        const text=blocks.filter((b):b is AnthropicTextBlock=>b.type==='text').map(b=>b.text).join('');
        // tool calls cut off by max tokens have incomplete input and are dropped
        const toolUses=truncated?[]:blocks.filter((b):b is AnthropicToolUseBlock=>b.type==='tool_use');
        const model=this.getOutputModel(output.model,flat);
        const streamingId=flat.enableStreaming?output.id:undefined;

        // usage, reasoning and finish reason are only applied to the first message
        const firstDefaults:ConvoCompletionMessage={
            ...this.getUsage(output.usage,model),
            finishReason:truncated?convoTruncatedFinishReason:undefined,
            reasoning:thinking.length?{
                text:thinking.map(b=>b.type==='thinking'?b.thinking:'').filter(t=>t).join('\n\n')||undefined,
                details:thinking,
                format:convoAnthropicReasoningFormat,
            }:undefined,
        };

        const messages:ConvoCompletionMessage[]=[];
        if(text || !toolUses.length){
            messages.push(createTextConvoCompletionMessage({
                flat,
                role:'assistant',
                content:text,
                model,
                streamingId,
                defaults:firstDefaults,
            }));
        }
        for(const t of toolUses){
            messages.push(createFunctionCallConvoCompletionMessage({
                flat,
                callFn:t.name,
                callParams:t.input,
                toolId:t.id,
                model,
                streamingId,
                defaults:messages.length?undefined:firstDefaults,
            }));
        }
        return messages;
    }

    private getEffortThinkingBudget(flat:FlatConvoConversation,model:string):number|undefined{
        // thinking does not support forced tool choice
        const forcedToolChoice=flat.toolChoice==='required' || typeof flat.toolChoice==='object';
        if(!flat.reasoningEffort || forcedToolChoice || !anthropicModelSupportsThinking(model)){
            return undefined;
        }
        return anthropicThinkingBudgets[flat.reasoningEffort];
    }

    /**
     * Returns the signed and redacted thinking blocks that can be sent back to the model
     */
    private getThinkingBlocks(reasoning:ConvoReasoning|undefined):(AnthropicThinkingBlock|AnthropicRedactedThinkingBlock)[]{
        if(this.disableSendReasoning || reasoning?.format!==convoAnthropicReasoningFormat || !Array.isArray(reasoning.details)){
            return [];
        }
        return (reasoning.details as AnthropicContentBlock[]).filter(isSendableThinkingBlock);
    }

    private getModelInfo(model:string):ConvoModelInfo|undefined{
        return this.models.find(m=>m.name===model)??this.models.find(m=>m.matchNameStart && model.startsWith(m.name));
    }

    private getOutputModel(outputModel:string,flat:FlatConvoConversation):string{
        if(!this.getModelInfo(outputModel) && flat.model && this.getModelInfo(flat.model.name)){
            return flat.model.name;
        }
        return outputModel||flat.model?.name||flat.responseModel||'unknown';
    }

    /**
     * Returns token usage including cache reads and writes as input tokens
     */
    private getUsage(usage:AnthropicUsage|undefined,model:string):ConvoTokenUsage{
        const info=this.getModelInfo(model);
        const inputPrice=info?.inputTokenPriceUsd??unknownConvoTokenPrice;
        const outputPrice=info?.outputTokenPriceUsd??unknownConvoTokenPrice;
        const input=usage?.input_tokens??0;
        const cacheWrite=usage?.cache_creation_input_tokens??0;
        const cacheRead=usage?.cache_read_input_tokens??0;
        const output=usage?.output_tokens??0;
        return {
            inputTokens:input+cacheWrite+cacheRead,
            outputTokens:output,
            cacheReadTokens:cacheRead,
            cacheWriteTokens:cacheWrite,
            tokenPrice:(
                input*inputPrice+
                cacheWrite*(info?.cacheWriteTokenPriceUsd??inputPrice*anthropicCacheWritePriceMultiplier)+
                cacheRead*(info?.cacheReadTokenPriceUsd??inputPrice*anthropicCacheReadPriceMultiplier)+
                output*outputPrice
            ),
        }
    }
}

const invalidToolIdReg=/[^\w-]/g;
const dataUrlReg=/^data:([^;,]+);base64,(.*)$/s;
const httpReg=/^https?:\/\//i;
const defaultFirstUserMessage='You can start the conversation';

/**
 * Appends a message or merges the content into the last message if it has the same role
 */
const pushMessage=(messages:AnthropicMessage[],role:AnthropicRole,content:AnthropicContentBlock[])=>{
    const last=messages[messages.length-1];
    if(last?.role===role){
        last.content.push(...content);
    }else{
        messages.push({role,content});
    }
}

const isThinkingBlock=(block:AnthropicContentBlock):block is AnthropicThinkingBlock|AnthropicRedactedThinkingBlock=>(
    block.type==='thinking' || block.type==='redacted_thinking'
);

const isSendableThinkingBlock=(block:AnthropicContentBlock):block is AnthropicThinkingBlock|AnthropicRedactedThinkingBlock=>(
    (block.type==='thinking' && block.signature)?true:block.type==='redacted_thinking'
);

const getLastCacheableBlock=(content:AnthropicContentBlock[]):AnthropicCacheable|undefined=>{
    for(let i=content.length-1;i>=0;i--){
        const b=content[i];
        if(b && !isThinkingBlock(b)){
            return b;
        }
    }
    return undefined;
}

/**
 * Returns true if the conversation is not in a tool use loop or the last tool use turn starts
 * with a thinking block
 */
const isLastToolTurnThinking=(messages:AnthropicMessage[]):boolean=>{
    const last=messages[messages.length-1];
    if(last?.role!=='user' || !last.content.some(c=>c.type==='tool_result')){
        return true;
    }
    const first=messages[messages.length-2]?.content[0];
    return first?isThinkingBlock(first):false;
}

const getContentBlocks=(content:string,parseImages:boolean):AnthropicContentBlock[]=>{
    if(!parseImages){
        return content.trim()?[{type:'text',text:content}]:[];
    }
    const blocks:AnthropicContentBlock[]=[];
    for(const item of parseMarkdownImages(content,{requireImgProtocol:true})){
        const source=item.image?getImageSource(item.image.url):undefined;
        if(source){
            blocks.push({type:'image',source});
        }else if(item.text?.trim()){
            blocks.push({type:'text',text:item.text});
        }
    }
    return blocks;
}

const getImageSource=(url:string):AnthropicImageSource|undefined=>{
    const match=dataUrlReg.exec(url);
    if(match){
        const mediaType=match[1]??'';
        return anthropicImageMediaTypes.includes(mediaType)?{type:'base64',media_type:mediaType,data:match[2]??''}:undefined;
    }
    return httpReg.test(url)?{type:'url',url}:undefined;
}

const getInputSchema=(msg:FlatConvoMessage):Record<string,any>=>{
    const scheme=msg._fnParams??(msg.fnParams?zodTypeToJsonScheme(msg.fnParams):undefined);
    return {type:'object',properties:{},...scheme};
}

const toInputObject=(value:any):Record<string,any>=>(
    (value && (typeof value === 'object') && !Array.isArray(value))?value:{}
);

const toAnthropicToolChoice=(choice:ConvoToolChoice|undefined):AnthropicToolChoice|undefined=>{
    if(!choice){
        return undefined;
    }
    if(typeof choice === 'object'){
        return {type:'tool',name:choice.name};
    }
    return {type:choice==='required'?'any':choice};
}
