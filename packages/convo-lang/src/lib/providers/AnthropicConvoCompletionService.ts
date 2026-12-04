import { NotFoundError, SecretManager, getErrorMessage, httpClient, joinPaths, shortUuid } from "@iyio/common";
import { parseJson5 } from "@iyio/json5";
import { logFlatConvoMessages } from "../convo-lib.js";
import { ConvoCompletionCtx, ConvoCompletionService, ConvoCompletionServiceFeatureSupport, ConvoModelInfo, FlatConvoConversationBase } from "../convo-types.js";
import { AnthropicContentBlockDelta, AnthropicMessagesRequest, AnthropicMessagesResponse, AnthropicStreamEvent, convoAnthropicInputType, convoAnthropicOutputType, defaultAnthropicApiVersion } from "./anthropic-lib.js";

export interface AnthropicConvoCompletionServiceOptions
{
    /**
     * @default 'anthropic'
     */
    serviceId?:string;
    apiKey?:string;

    /**
     * @default 'https://api.anthropic.com'
     */
    apiBaseUrl?:string;

    /**
     * @default '/v1/messages'
     */
    messagesEndpoint?:string;

    /**
     * Value of the `anthropic-version` header
     * @default '2023-06-01'
     */
    apiVersion?:string;
    secretManager?:SecretManager;
    secretsName?:string;
    models?:ConvoModelInfo[];

    /**
     * Additional headers sent with each request. Use the `anthropic-beta` header to enable beta features.
     */
    headers?:Record<string,string>;
    isFallback?:boolean;

    /** Whether to log HTTP requests and responses for debugging purposes */
    logRequests?:boolean;
    canComplete?:(model:string|undefined,flat:FlatConvoConversationBase)=>boolean;
}

/**
 * Completes conversations using the Anthropic Messages API. Supports streaming and cancellation.
 */
export class AnthropicConvoCompletionService implements ConvoCompletionService<AnthropicMessagesRequest,AnthropicMessagesResponse>
{
    public readonly serviceId:string;
    public readonly inputType=convoAnthropicInputType;
    public readonly outputType=convoAnthropicOutputType;

    private readonly apiKey?:string;
    private readonly url:string;
    private readonly apiVersion:string;
    private readonly secretManager?:SecretManager;
    private readonly secretsName?:string;
    private readonly models:ConvoModelInfo[];
    private readonly headers:Record<string,string>;
    private readonly isFallback:boolean;
    private readonly logRequests:boolean;
    private readonly _canComplete?:(model:string|undefined,flat:FlatConvoConversationBase)=>boolean;

    public constructor({
        serviceId='anthropic',
        apiKey,
        apiBaseUrl='https://api.anthropic.com',
        messagesEndpoint='/v1/messages',
        apiVersion=defaultAnthropicApiVersion,
        secretManager,
        secretsName,
        models=[],
        headers,
        isFallback=false,
        logRequests=false,
        canComplete,
    }:AnthropicConvoCompletionServiceOptions={}){
        this.serviceId=serviceId;
        this.apiKey=apiKey;
        this.url=joinPaths(apiBaseUrl,messagesEndpoint);
        this.apiVersion=apiVersion;
        this.secretManager=secretManager;
        this.secretsName=secretsName;
        this.models=[...models];
        this.isFallback=isFallback;
        this.logRequests=logRequests;
        this._canComplete=canComplete;
        this.headers={
            'content-type':'application/json',
            // required for requests made directly from browsers
            ...(typeof window!=='undefined'?{'anthropic-dangerous-direct-browser-access':'true'}:{}),
            ...headers,
        };
    }

    public getSupportAsync(modelName:string):Promise<ConvoCompletionServiceFeatureSupport>{
        return Promise.resolve({
            streaming:true,
        });
    }

    public canComplete(model:string|undefined,flat:FlatConvoConversationBase):boolean
    {
        if(!model){
            return this.isFallback;
        }
        if(this._canComplete){
            return this._canComplete(model,flat);
        }
        return this.models.some(m=>m.name===model);
    }

    public async getModelsAsync(){
        return [...this.models];
    }

    private apiKeyPromise?:Promise<string|undefined>;
    private getApiKeyAsync(apiKeyOverride:string|undefined):Promise<string|undefined>{
        if(apiKeyOverride){
            return Promise.resolve(apiKeyOverride);
        }
        return this.apiKeyPromise??(this.apiKeyPromise=(async ()=>{
            if(this.apiKey || !this.secretManager || !this.secretsName){
                return this.apiKey;
            }
            const {apiKey}=await this.secretManager.requireSecretTAsync<{apiKey:string}>(this.secretsName,true);
            return apiKey;
        })());
    }

    public async completeConvoAsync(
        input:AnthropicMessagesRequest,
        flat:FlatConvoConversationBase,
        ctx:ConvoCompletionCtx<AnthropicMessagesRequest,AnthropicMessagesResponse>
    ):Promise<AnthropicMessagesResponse>{
        const apiKey=await this.getApiKeyAsync(flat.apiKey);
        if(flat.apiKey){
            flat.apiKeyUsedForCompletion=true;
        }
        const url=flat.responseEndpoint??this.url;
        const log=this.logRequests || flat.logNetworkRequests;
        const headers:Record<string,string|undefined>={
            'x-api-key':apiKey,
            'anthropic-version':this.apiVersion,
            ...this.headers,
        };

        await ctx.beforeComplete?.(this,input,flat);

        if(flat.logNetworkRequests){
            console.log('## Flat Messages before network');
            logFlatConvoMessages(flat.messages);
        }

        const response=(
            flat.returnEmpty?
                createEmptyResponse(input.model)
            :input.stream?
                await this.streamAsync(url,input,headers,log,flat,ctx)
            :
                await httpClient().postAsync<AnthropicMessagesResponse>(url,input,{
                    headers,
                    readErrors:true,
                    log,
                    cancel:ctx.cancelToken,
                })
        );

        if(!response){
            throw new NotFoundError();
        }

        if(flat.logNetworkRequests){
            console.log('## Completion after network',response);
        }

        return response;
    }

    /**
     * Streams a response and merges stream events into a single response. When canceled text and
     * thinking received before cancellation are returned and tool calls are dropped.
     */
    private async streamAsync(
        url:string,
        input:AnthropicMessagesRequest,
        headers:Record<string,string|undefined>,
        log:boolean|undefined,
        flat:FlatConvoConversationBase,
        ctx:ConvoCompletionCtx<AnthropicMessagesRequest,AnthropicMessagesResponse>
    ):Promise<AnthropicMessagesResponse>{
        const cancel=ctx.cancelToken;
        const mid=shortUuid();
        const response=createEmptyResponse(input.model,mid);
        const toolInputs:Record<number,string[]>={};

        try{
            for await(const evt of httpClient().streamSseAsync<AnthropicStreamEvent>({
                url,
                body:input,
                headers,
                logStreamErrors:true,
                readErrors:true,
                log,
                cancel,
            },cancel)){
                const data=evt.data;
                if(!data){
                    continue;
                }

                switch(data.type){

                    case 'message_start':
                        if(data.message.model){
                            response.model=data.message.model;
                        }
                        response.usage={...response.usage,...data.message.usage};
                        break;

                    case 'content_block_start':
                        response.content[data.index]={...data.content_block};
                        if(data.content_block.type==='tool_use'){
                            toolInputs[data.index]=[];
                        }
                        break;

                    case 'content_block_delta':
                        await this.applyDeltaAsync(response,data.index,data.delta,toolInputs,mid,flat,ctx);
                        break;

                    case 'content_block_stop':{
                        const block=response.content[data.index];
                        const buf=toolInputs[data.index];
                        if(block?.type==='tool_use' && buf){
                            delete toolInputs[data.index];
                            const json=buf.join('');
                            try{
                                block.input=json?parseJson5(json):{};
                            }catch(ex){
                                response.content[data.index]={
                                    type:'text',
                                    text:`Unable to parse arguments for ${block.name} - ${getErrorMessage(ex)}\n${json}`,
                                };
                            }
                        }
                        break;
                    }

                    case 'message_delta':
                        if(data.delta.stop_reason){
                            response.stop_reason=data.delta.stop_reason;
                        }
                        if(data.usage){
                            response.usage={...response.usage,...data.usage};
                        }
                        break;

                    case 'error':
                        throw new Error(`Anthropic stream error - ${data.error.message}`);
                }
            }
        }catch(ex){
            if(!cancel?.isCanceled){
                throw ex;
            }
        }

        // tool calls of canceled streams are incomplete and are dropped
        const canceled=cancel?.isCanceled??false;
        response.content=response.content.filter(b=>b && !(canceled && b.type==='tool_use'));

        return response;
    }

    private async applyDeltaAsync(
        response:AnthropicMessagesResponse,
        index:number,
        delta:AnthropicContentBlockDelta,
        toolInputs:Record<number,string[]>,
        mid:string,
        flat:FlatConvoConversationBase,
        ctx:ConvoCompletionCtx<AnthropicMessagesRequest,AnthropicMessagesResponse>
    ){
        const block=response.content[index];
        switch(delta.type){

            case 'text_delta':
                if(block?.type==='text'){
                    block.text+=delta.text;
                }
                if(ctx.onChunk){
                    await ctx.onChunk(this,{id:nextChunkId(),mid,type:'content',chunk:delta.text},flat);
                }
                break;

            case 'thinking_delta':
                if(block?.type==='thinking'){
                    block.thinking+=delta.thinking;
                }
                break;

            case 'signature_delta':
                if(block?.type==='thinking'){
                    block.signature=delta.signature;
                }
                break;

            case 'input_json_delta':
                toolInputs[index]?.push(delta.partial_json);
                if(ctx.onChunk && block?.type==='tool_use'){
                    await ctx.onChunk(this,{id:nextChunkId(),mid,type:'function',functionName:block.name,chunk:delta.partial_json},flat);
                }
                break;
        }
    }
}

const createEmptyResponse=(model:string,id=shortUuid()):AnthropicMessagesResponse=>({
    id,
    type:'message',
    role:'assistant',
    model,
    content:[],
    stop_reason:null,
    usage:{input_tokens:0,output_tokens:0},
});

let chunkId=0;
const nextChunkId=()=>(++chunkId).toString();
