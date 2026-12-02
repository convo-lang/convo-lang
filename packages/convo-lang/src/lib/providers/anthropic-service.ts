import { Scope, ScopeRegistration, secretManager } from "@iyio/common";
import { BaseOpenAiConvoCompletionService } from "../BaseOpenAiConvoCompletionService.js";
import { BaseOpenAiConvoConverter } from "../BaseOpenAiConvoConverter.js";
import { convoCompletionService, convoConversationConverterProvider } from "../convo.deps.js";
import { ChatCompletionReasoningDetail } from "../open-ai/resources/chat/completions.js";
import { convoAnthropicInputType, convoAnthropicOutputType } from "./anthropic-lib.js";
import { defaultAnthropicChatModel, knownConvoAnthropicModels } from "./anthropic-models.js";
import { anthropicApiKeyParam, anthropicBaseUrlParam, anthropicChatModelParam, anthropicSecretsParam, anthropicVisionModelParam } from "./anthropic-params.js";

export const convoAnthropicModule=(scope:ScopeRegistration)=>{
    scope.implementService(convoCompletionService,createAnthropicConvoServiceFromScope);
    scope.addProvider(convoConversationConverterProvider,createAnthropicConvoConverterFromScope);
}

export const createAnthropicConvoServiceFromScope=(scope:Scope):BaseOpenAiConvoCompletionService=>{
    return new BaseOpenAiConvoCompletionService({
        serviceId:'anthropic',
        apiKey:scope.to(anthropicApiKeyParam).get(),
        apiBaseUrl:scope.to(anthropicBaseUrlParam).get(),
        completionsEndpoint:'/v1/messages',
        secretManager:scope.to(secretManager).get(),
        secretsName:scope.to(anthropicSecretsParam).get(),
        inputType:convoAnthropicInputType,
        outputType:convoAnthropicOutputType,
        models:knownConvoAnthropicModels,
        apiKeyHeader:'x-api-key',
        apiKeyHeaderValuePrefix:null,
        headers:{
            'content-type':'application/json',
            'anthropic-version':'2023-06-01',
        },
        updateRequest:(body)=>{
            body['max_tokens']=8000;
        }

    });
}

/**
 * Creates a converter for the Anthropic messages API. Thinking blocks are captured as reasoning
 * but are not sent back since requests are sent in OpenAI format.
 */
export const createAnthropicConvoConverterFromScope=(scope:Scope):BaseOpenAiConvoConverter=>{
    return new BaseOpenAiConvoConverter({
        chatModel:scope.to(anthropicChatModelParam).get()??defaultAnthropicChatModel.name,
        visionModel:scope.to(anthropicVisionModelParam).get(),
        supportedInputTypes:[convoAnthropicInputType],
        supportedOutputTypes:[convoAnthropicOutputType],
        models:knownConvoAnthropicModels,
        disableSendReasoning:true,
        transformOutput:(output)=>{
            const co:any=output;
            const blocks:any[]=Array.isArray(co.content)?co.content:[];
            const reasoningDetails:ChatCompletionReasoningDetail[]=blocks
                .filter(c=>c.type==='thinking' || c.type==='redacted_thinking')
                .map(c=>(
                    c.type==='thinking'?
                        {type:'reasoning.text',text:c.thinking,signature:c.signature}
                    :
                        {type:'reasoning.encrypted',data:c.data}
                ));
            const out={...output};
            out.choices=[{
                index:0,
                message:{
                    role:co.role,
                    content:blocks.filter(c=>c.type==='text').map(c=>c.text).join('\n')||null,
                    refusal:null,
                    reasoning:reasoningDetails.map(d=>d.text).filter(t=>t).join('\n\n')||null,
                    reasoning_details:reasoningDetails.length?reasoningDetails:undefined,
                },
                logprobs:null,
                finish_reason:(
                    co.stop_reason==='max_tokens'?
                        'length'
                    :co.stop_reason==='tool_use'?
                        'tool_calls'
                    :
                        'stop'
                ),
            }]
            out.usage={
                prompt_tokens:co.usage.input_tokens,
                completion_tokens:co.usage.output_tokens,
                total_tokens:co.usage.input_tokens+co.usage.output_tokens
            }
            return out;
        }
    });
}
