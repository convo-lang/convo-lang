import { NotFoundError, SecretManager, deepClone, getErrorMessage, httpClient, joinPaths, shortUuid, uuid } from "@iyio/common";
import { logFlatConvoMessages } from "./convo-lib.js";
import { ChatCompletionRequest } from "./convo-openai-types.js";
import { ConvoCompletionCtx, ConvoCompletionService, ConvoCompletionServiceFeatureSupport, ConvoEmbeddingsGenerationRequest, ConvoEmbeddingsGenerationResult, ConvoEmbeddingsGenerationSupportRequest, ConvoEmbeddingsService, ConvoModelInfo, ConvoTranscriptionRequest, ConvoTranscriptionResult, ConvoTranscriptionResultProviderBase, ConvoTranscriptionService, ConvoTranscriptionSupportRequest, ConvoTtsRequest, ConvoTtsResult, ConvoTtsService, FlatConvoConversationBase } from "./convo-types.js";
import { ChatCompletionReasoningDetail } from './open-ai/resources/chat/completions.js';
import { ChatCompletion, ChatCompletionChunk, ChatCompletionMessageToolCall } from './open-ai/resources/chat/index.js';
import { CompletionUsage } from "./open-ai/resources/completions.js";
import { PromiseResultType, ResultType, StatusCode } from "./result-type.js";

export interface BaseOpenAiConvoCompletionServiceOptions
{
    apiKey?:string;
    apiBaseUrl?:string;
    completionsEndpoint?:string;
    secretManager?:SecretManager;
    secretsName?:string;
    models?:ConvoModelInfo[];
    getModelsAsync?:()=>Promise<ConvoModelInfo[]>;
    inputType:string;
    outputType:string;
    apiKeyHeader?:string;
    apiKeyHeaderValuePrefix?:string|null;
    headers?:Record<string,string>;
    updateRequest?:(requestBody:Record<string,any>,headers:Record<string,string|undefined>)=>void;
    completeAsync?:(input:ChatCompletionRequest,flat:FlatConvoConversationBase,apiKey:string|undefined,url:string)=>Promise<ChatCompletion|undefined>;
    isFallback?:boolean;
    serviceId:string;
    /** Whether to log HTTP requests and responses for debugging purposes */
    logRequests?:boolean;
    canComplete?:(model:string|undefined,flat:FlatConvoConversationBase)=>boolean;
    supportsTranscription?:boolean;
    supportsTts?:boolean;

    /**
     * URL used for app attribution. Sent as the `HTTP-Referer` header.
     * @default 'https://convo-lang.ai'
     */
    appUrl?:string;

    /**
     * Display name used for app attribution. Sent as the `X-OpenRouter-Title` header.
     * @default 'Convo-Lang'
     */
    appTitle?:string;

    /**
     * Comma separated list of app categories. Sent as the `X-OpenRouter-Categories` header.
     * @default 'programming-app'
     */
    appCategories?:string;

    /**
     * If true app attribution headers are not sent. Attribution headers are never sent in
     * browser environments.
     */
    disableAppAttribution?:boolean;
}

export class BaseOpenAiConvoCompletionService implements
    ConvoCompletionService<ChatCompletionRequest,ChatCompletion>,
    ConvoTranscriptionService,
    ConvoTtsService,
    ConvoEmbeddingsService
{
    public readonly serviceId:string;
    public readonly inputType:string;
    public readonly outputType:string;

    private readonly secretManager?:SecretManager;
    private readonly apiKey?:string;
    private readonly apiBaseUrl:string;
    private readonly completionsEndpoint:string;
    private readonly secretsName?:string;
    private readonly models?:ConvoModelInfo[];
    private readonly apiKeyHeader:string;
    private readonly apiKeyHeaderValuePrefix?:string;
    private readonly headers:Record<string,string>;
    private readonly isFallback:boolean;
    private readonly logRequests:boolean;
    private readonly supportsTranscription:boolean;
    private readonly supportsTts:boolean;
    private readonly updateRequest?:(requestBody:Record<string,any>,headers:Record<string,string|undefined>)=>void;
    private readonly completeAsync?:(input:ChatCompletionRequest,flat:FlatConvoConversationBase,apiKey:string|undefined,url:string)=>Promise<ChatCompletion|undefined>;
    private readonly _getModelsAsync?:()=>Promise<ConvoModelInfo[]>;
    private readonly _canComplete?:(model:string|undefined,flat:FlatConvoConversationBase)=>boolean;

    public constructor({
        apiKey,
        secretManager,
        secretsName,
        apiBaseUrl='https://api.openai.com',
        completionsEndpoint='/v1/chat/completions',
        inputType,
        outputType,
        models,
        isFallback=false,
        apiKeyHeader='Authorization',
        apiKeyHeaderValuePrefix='Bearer ',
        headers={
            'Content-Type':'application/json'
        },
        serviceId,
        logRequests=false,
        completeAsync,
        updateRequest,
        getModelsAsync,
        canComplete,
        supportsTranscription=false,
        supportsTts=false,
        appUrl='https://convo-lang.ai',
        appTitle='Convo-Lang',
        appCategories='programming-app',
        disableAppAttribution=false,
    }:BaseOpenAiConvoCompletionServiceOptions){
        this.serviceId=serviceId;
        this.apiKey=apiKey;
        this.apiBaseUrl=apiBaseUrl;
        this.completionsEndpoint=completionsEndpoint;
        this.secretManager=secretManager;
        this.secretsName=secretsName;
        this.inputType=inputType;
        this.outputType=outputType;
        this.isFallback=isFallback;
        this.models=models;
        this.apiKeyHeader=apiKeyHeader;
        this.apiKeyHeaderValuePrefix=apiKeyHeaderValuePrefix??undefined;
        this.logRequests=logRequests;
        this.supportsTranscription=supportsTranscription;
        this.supportsTts=supportsTts;
        this.completeAsync=completeAsync;
        this.headers=(disableAppAttribution || typeof window!=='undefined')?headers:{
            'HTTP-Referer':appUrl,
            'X-OpenRouter-Title':appTitle,
            ...(appCategories?{'X-OpenRouter-Categories':appCategories}:{}),
            ...headers,
        };
        this.updateRequest=updateRequest;
        this._getModelsAsync=getModelsAsync;
        this._canComplete=canComplete;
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
        return this.models?.some(m=>m.name===model)??false;
    }

    private clientPromises:Record<string,Promise<ApiClient>>={};
    private async getApiClientAsync(apiKeyOverride:string|undefined,endpoint:string|undefined,childEndpoint?:string):Promise<ApiClient>
    {
        const url=endpoint??joinPaths(this.apiBaseUrl,childEndpoint??this.completionsEndpoint);
        const key=`${url}:::${apiKeyOverride??'.'}`

        return await (this.clientPromises[key]??(this.clientPromises[key]=(async ()=>{
            let apiKey=apiKeyOverride??this.apiKey;
            if(!apiKey && this.secretManager && this.secretsName){
                const {apiKey:key}=await this.secretManager.requireSecretTAsync<{apiKey:string}>(this.secretsName,true);
                apiKey=key;
            }
            return {
                apiKey,
                url,
            }
        })()));
    }

    public async completeConvoAsync(
        input:ChatCompletionRequest,
        flat:FlatConvoConversationBase,
        ctx:ConvoCompletionCtx<ChatCompletionRequest,ChatCompletion>
    ):Promise<ChatCompletion>{
        const client=await this.getApiClientAsync(flat.apiKey??undefined,flat.responseEndpoint);
        if(flat.apiKey && flat.apiKey===client.apiKey){
            flat.apiKeyUsedForCompletion=true;
        }

        const headers:Record<string,string|undefined>={
            [this.apiKeyHeader]:client.apiKey?((this.apiKeyHeaderValuePrefix??'')+client.apiKey):undefined,
            ...this.headers
        }

        if(this.updateRequest){
            input={...input}
            this.updateRequest(input,headers);
        }

        await ctx.beforeComplete?.(this,input,flat);

        let completion:ChatCompletion|undefined;

        if(flat.logNetworkRequests){
            console.log('## Flat Messages before network');
            logFlatConvoMessages(flat.messages);
        }

        if(this.completeAsync){
            completion=await this.completeAsync(input,flat,client.apiKey,client.url);
        }else if(flat.returnEmpty){
            completion={
                id:uuid(),
                choices: [],
                created: Date.now(),
                model: 'empty',
                object: 'chat.completion',
            }
        }else{

            if(!input.stream){
                completion=await httpClient().postAsync<ChatCompletion>(
                    client.url,
                    input,
                    {
                        headers,
                        readErrors:true,
                        log:this.logRequests||flat.logNetworkRequests,
                        cancel:ctx.cancelToken,
                    }
                );
            }else{
                const content:string[]=[];
                const reasoning:string[]=[];
                const reasoningDetails:ChatCompletionReasoningDetail[]=[];
                const argBuffers:Record<number,string[]>={};
                let model='';
                let usage:CompletionUsage|undefined;
                const choice:ChatCompletion.Choice={
                    index:0,
                    finish_reason:'stop',
                    logprobs:null,
                    message:{
                        role:'assistant',
                        content:null,
                        refusal:null
                    }
                }

                const mid=shortUuid();

                const cancel=ctx.cancelToken;
                try{
                    for await(const evt of httpClient().streamSseAsync<ChatCompletionChunk>({
                        url:client.url,
                        body:input,
                        headers,
                        endDataFlag:'[DONE]',
                        logStreamErrors:true,
                        readErrors:true,
                        log:this.logRequests||flat.logNetworkRequests,
                        cancel,
                    },cancel)){
                        if(!evt.data){
                            continue;
                        }

                        const chunk=evt.data;


                        if(chunk.model){
                            model=chunk.model;
                        }

                        if(chunk.usage){
                            usage=chunk.usage;
                        }

                        const c=chunk.choices?.[0];

                        if(!c){
                            continue;
                        }
                        if(c.finish_reason){
                            choice.finish_reason=c.finish_reason;
                        }
                        if(c.logprobs){
                            choice.logprobs=c.logprobs;
                        }
                        if(c.delta){
                            for(const e in c.delta){
                                switch(e as keyof typeof c.delta){

                                    case 'content':
                                        if(c.delta.content!==null && c.delta.content!==undefined){
                                            content.push(c.delta.content);
                                            if(ctx.onChunk){
                                                await ctx.onChunk(this,{id:nextChunkId(),mid,type:'content',chunk:c.delta.content},flat);
                                            }
                                        }
                                        break;

                                    case 'reasoning':
                                        if(c.delta.reasoning){
                                            reasoning.push(c.delta.reasoning);
                                        }
                                        break;

                                    case 'reasoning_details':
                                        if(c.delta.reasoning_details){
                                            mergeReasoningDetails(reasoningDetails,c.delta.reasoning_details);
                                        }
                                        break;

                                    case 'tool_calls':
                                        if(c.delta.tool_calls){
                                            choice.message.tool_calls=await this.mergeToolCallsAsync(ctx,flat,mid,argBuffers,choice.message.tool_calls??[],c.delta.tool_calls);
                                        }
                                        break;

                                    default:{
                                        const v=c.delta[e as keyof typeof c.delta];
                                        if(v!==undefined && v!==null){
                                            (choice.message as any)[e]=v;
                                        }
                                    }

                                }
                            }
                        }

                    }
                }catch(ex){
                    if(!cancel?.isCanceled){
                        throw ex;
                    }
                }

                // tool calls of canceled streams are incomplete and are dropped
                const canceled=cancel?.isCanceled??false;
                if(canceled){
                    delete choice.message.tool_calls;
                }else{
                    for(const e in argBuffers){
                        const buf=argBuffers[e];
                        if(!buf){
                            continue;
                        }
                        const index=Number(e);
                        const fn=choice.message.tool_calls?.[index];
                        if(fn?.function){
                            fn.function.arguments=buf.join('');
                        }
                    }
                }

                if(content.length){
                    choice.message.content=content.join('');
                }
                if(reasoning.length){
                    choice.message.reasoning=reasoning.join('');
                }
                if(reasoningDetails.length){
                    choice.message.reasoning_details=reasoningDetails;
                }

                completion={
                    id:mid,
                    created:Date.now(),
                    model,
                    usage,
                    object:'chat.completion',
                    choices:(canceled && !content.length)?[]:[choice],
                }
            }
        }

        if(!completion){
            throw new NotFoundError();
        }

        if(flat.logNetworkRequests){
            console.log('## Completion after network');
            logCompletionMessages(completion);
        }

        return completion;
    }

    private async mergeToolCallsAsync(
        ctx:ConvoCompletionCtx<ChatCompletionRequest,ChatCompletion>,
        flat:FlatConvoConversationBase,
        mid:string,
        argBuffers:Record<number,string[]>,
        calls:ChatCompletionMessageToolCall[],
        deltas:ChatCompletionChunk.Choice.Delta.ToolCall[]
    ):Promise<ChatCompletionMessageToolCall[]>{
        for(let i=0;i<deltas.length;i++){
            const d=deltas[i];
            if(!d){
                continue;
            }
            const index=d.index??1;
            const call=calls[index]??(calls[index]={
                id:d.id??uuid(),
                function:{name:d.function?.name??'',arguments:''},
                type:'function',
            });

            if(d.function?.arguments){
                const buf=argBuffers[index]??(argBuffers[index]=[]);
                buf.push(d.function.arguments);
                if(ctx.onChunk){
                    await ctx.onChunk(this,{id:nextChunkId(),mid,type:'function',functionName:call.function.name,chunk:d.function.arguments},flat);
                }
            }

        }
        return calls;
    }

    public async getModelsAsync(){
        if(this.models){
            return [...this.models];
        }
        if(this._getModelsAsync){
            return await this._getModelsAsync();
        }
        return [];
    }

    protected maxSpeakerRefs=4;

    public canTranscribe(request:ConvoTranscriptionSupportRequest):Promise<boolean>{
        return this.canTranscribeAsync(request);
    }
    protected canTranscribeAsync(request:ConvoTranscriptionSupportRequest):Promise<boolean>{
        return Promise.resolve(this.supportsTranscription);
    }
    public async transcribeAsync({
        audio,
        labelSpeakers,
        includeSegments=labelSpeakers,
        speakerRefs,
        model=includeSegments?'gpt-4o-transcribe-diarize':'gpt-4o-mini-transcribe',
    }:ConvoTranscriptionRequest):Promise<ConvoTranscriptionResult>
    {
        const startTime=Date.now();
        const index=++nextTransIndex;
        const getDefaults=()=>{
            const now=Date.now();
            return {
                startTime,
                endTime:now,
                requestTime:now-startTime,
                index,
                file:audio,
            }
        }
        try{
            const form=new FormData();
            form.append('model',model);
            form.append('chunking_strategy','auto');
            form.append('file',audio);
            //form.append('file',new Blob([audio],{type:'audio/wav'}));
            form.append('response_format',includeSegments?'diarized_json':'json');
            if(labelSpeakers && speakerRefs?.length){
                speakerRefs.sort((a,b)=>(b.priority??0)-(a.priority??0));
                for(let i=0,l=Math.min(this.maxSpeakerRefs,speakerRefs.length);i<l;i++){
                    const s=speakerRefs[i];
                    if(!s){
                        continue;
                    }
                    form.append(`known_speaker_names[]`,s.id);
                    form.append(`known_speaker_references[]`,s.sampleBase64Url);
                }
            }
            const client=await this.getApiClientAsync(undefined,undefined,'/v1/audio/transcriptions');

            const headers:Record<string,string|undefined>={
                [this.apiKeyHeader]:client.apiKey?((this.apiKeyHeaderValuePrefix??'')+client.apiKey):undefined,
                ...this.headers
            }
            const r=await httpClient().postAsync<ConvoTranscriptionResultProviderBase>(
                client.url,
                form,
                {
                    rawBody:true,
                    headers:{...headers,'Content-Type':undefined},
                    readErrors:true,
                    log:this.logRequests,
                }
            );
            if(!r){
                return {
                    success:false,
                    error:{
                        message:'Empty response returned',
                        error:null,
                    },
                    ...getDefaults(),
                }
            }else{
                return {
                    success:true,
                    ...r,
                    ...getDefaults(),
                }
            }
        }catch(ex){
            console.error('Transcription failed',ex);
            return {
                success:false,
                error:{
                    message:getErrorMessage(ex),
                    error:ex,
                },
                ...getDefaults(),
            }
        }
    }



    public canConvertToSpeech(request:ConvoTtsRequest):Promise<boolean>
    {
        return this.canConvertToSpeechAsync(request);
    }
    protected canConvertToSpeechAsync(request:ConvoTtsRequest):Promise<boolean>{
        return Promise.resolve(this.supportsTts);
    }
    public async convertToSpeechAsync(request:ConvoTtsRequest):Promise<ConvoTtsResult>{

        const client=await this.getApiClientAsync(undefined,undefined,'/v1/audio/speech');

        const headers:Record<string,string|undefined>={
            [this.apiKeyHeader]:client.apiKey?((this.apiKeyHeaderValuePrefix??'')+client.apiKey):undefined,
            ...this.headers
        };

        const r=await httpClient().postAsync<Response>(
            client.url,
            {
                model:request.model??'tts-1',
                input:request.text,
                voice:request.voice||'ash'
            },
            {
                headers,
                readErrors:true,
                log:this.logRequests,
                returnFetchResponse:true,
            }
        );

        if(!r){
            return {
                success:false,
                error:'No response return from API',
            };
        }
        if(!r.ok){
            try{
                const text=await r.text();
                return {
                    success:false,
                    error:text,
                }
            }catch{
                return {
                    success:false,
                    error:`API error response - ${r.status}`,
                }
            }
        }else{
            try{
                return {
                    success:true,
                    tts:{audio:await r.blob()},
                }
            }catch(ex){
                return {
                    success:false,
                    error:`Failed to read audio from API - ${getErrorMessage(ex)}`,
                }
            }
        }

    }

    public canGenerateEmbeddings(request:ConvoEmbeddingsGenerationSupportRequest):ResultType<boolean>
    {
        return {success:true,result:true};    
    }

    public async generateEmbeddingsAsync(request:ConvoEmbeddingsGenerationRequest):PromiseResultType<ConvoEmbeddingsGenerationResult>
    {
        const client=await this.getApiClientAsync(undefined,undefined,'/v1/embeddings');

        const headers:Record<string,string|undefined>={
            [this.apiKeyHeader]:client.apiKey?((this.apiKeyHeaderValuePrefix??'')+client.apiKey):undefined,
            ...this.headers
        };
        const model=request.model??'text-embedding-3-small';

        const r=await httpClient().postAsync<Response>(
            client.url,
            {
                model,
                input:request.text,
                encoding_format:request.format,
                dimensions:request.dimensions,
            },
            {
                headers,
                readErrors:true,
                log:this.logRequests,
                returnFetchResponse:true,
            }
        );

        if(!r){
            return {
                success:false,
                error:'No response return from API',
                statusCode:500,
            };
        }
        if(!r.ok){
            try{
                const text=await r.text();
                return {
                    success:false,
                    error:text,
                    statusCode:r.status as StatusCode,
                }
            }catch{
                return {
                    success:false,
                    error:`API error response - ${r.status}`,
                    statusCode:r.status as StatusCode,
                }
            }
        }else{
            try{
                const data=await r.json() as OpenAIEmbeddingsResponse;
                return {
                    success:true,
                    result:{
                        model,
                        provider:this.serviceId,
                        format:request.format,
                        text:request.text,
                        embedding:data?.data?.[0]?.embedding,
                        usage:data?.usage?{
                            inputTokens:data.usage.prompt_tokens,
                            outputTokens:data.usage.total_tokens,
                            tokenPrice:0,
                        }:undefined
                    }
                }
            }catch(ex){
                return {
                    success:false,
                    error:`Failed to read audio from API - ${getErrorMessage(ex)}`,
                    statusCode:500,
                }
            }
        }
    }
}


let nextTransIndex=1;

/**
 * Merges streamed reasoning detail deltas into details. Deltas with the same index are combined by
 * appending their text, summary and data. The last signature is kept.
 */
const mergeReasoningDetails=(details:ChatCompletionReasoningDetail[],deltas:ChatCompletionReasoningDetail[])=>{
    for(const d of deltas){
        const index=d.index??details.length;
        const existing=details.find(e=>e.index===index);
        if(!existing){
            details.push({...d,index});
            continue;
        }
        if(d.text){
            existing.text=(existing.text??'')+d.text;
        }
        if(d.summary){
            existing.summary=(existing.summary??'')+d.summary;
        }
        if(d.data){
            existing.data=(existing.data??'')+d.data;
        }
        if(d.signature){
            existing.signature=d.signature;
        }
    }
}


interface ApiClient
{
    apiKey?:string;
    url:string;
}

let chunkId=0;
let prefix='';
const nextChunkId=()=>{
    chunkId++;
    if(chunkId>100000000){
        prefix+='_';
        chunkId=1;
    }
    return prefix+chunkId;
}

export interface OpenAIEmbeddingsResponse {
    object: string;
    data:   Datum[];
    model:  string;
    usage:  Usage;
}

export interface Datum {
    object:    string;
    index:     number;
    embedding: number[];
}

export interface Usage {
    prompt_tokens: number;
    total_tokens:  number;
}

const logCompletionMessages=(completion:ChatCompletion)=>{
    const copy:Partial<ChatCompletion>={...completion}
    delete copy.choices;
    (copy as any).choices=`${completion.choices.length} choices`;
    console.log(copy);
    for(let i=0;i<completion.choices.length;i++){
        let c:Partial<ChatCompletion.Choice>=completion.choices[i]??{}
        if(c.message?.content && c.message.content.length>500){
            c=deepClone(c);
            c.message!.content=c.message!.content.substring(0,500);
        }
        console.log(`Choice ${i}`,c);

    }

}