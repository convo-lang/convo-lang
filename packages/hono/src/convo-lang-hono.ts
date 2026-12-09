import { completeConvoUsingCompletionServiceAsync, convertConvoInputAsync, convoAnyModelName, ConvoCompletionChunk, ConvoCompletionCtx, ConvoCompletionMessage, ConvoCompletionService, convoCompletionService, ConvoCompletionServiceAndModel, ConvoCompletionServiceFeatureSupport, convoConversationConverterProvider, ConvoDb, ConvoDbActionDeleteEdge, ConvoDbActionDeleteEmbedding, ConvoDbActionDeleteNode, ConvoDbActionInsertEdge, ConvoDbActionInsertEmbedding, ConvoDbActionInsertNode, ConvoDbActionUpdateEdge, ConvoDbActionUpdateEmbedding, ConvoDbActionUpdateNode, ConvoDbCommand, ConvoDbDriverBlobStream, ConvoDbInstanceMap, ConvoEmbeddingsGenerationSupportRequest, convoEmbeddingsService, type ConvoHttpToInputRequest, ConvoIdentityChainOptions, getConvoIdentityChainOptions, type ConvoModelInfo, ConvoNodeQuery, ConvoNodeStreamItem, convoTranscriptionRequestToSupportRequest, convoTranscriptionService, ConvoTtsRequest, convoTtsService, type FlatConvoConversation, FlatConvoConversationBase, getConvoCompletionServiceAsync, getConvoCompletionServiceModelsAsync, getConvoCompletionServicesForModelAsync, normalizeConvoNodePath } from "@convo-lang/convo-lang";
import { CancelToken, getContentType, minuteMs, uuid } from "@iyio/common";
import { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { logger } from 'hono/logger';
import { streamSSE } from 'hono/streaming';
import { timeout } from 'hono/timeout';
import z from "zod";
import { initConvoHonoAsync } from "./convo-lang-hono-init.js";

export const ConvoTokenQuotaScheme=z.object({
    id:z.string(),
    usage:z.number(),
    cap:z.number().optional(),
})
export type ConvoTokenQuota=z.infer<typeof ConvoTokenQuotaScheme>;

/**
 * An identity path with optional identity chain options. Identity chain options are supplied by
 * the trusted host and can not be overwritten by callers.
 */
export interface ConvoDbIdentityPath extends ConvoIdentityChainOptions
{
    /**
     * Normalized node path permissions are evaluated from
     */
    identityPath:string;
}

/**
 * The identity of a caller accessing a ConvoDb.
 * - `string` Normalized node path permissions are evaluated from
 * - `ConvoDbIdentityPath` Normalized node path permissions are evaluated from along with an optional
 *   identity collection and chaining options
 * - `{unrestricted:true}` The caller is trusted and is given unrestricted access to the database
 * - `null` or `undefined` The caller is not authorized and a 401 is returned
 */
export type ConvoDbIdentity=string|ConvoDbIdentityPath|{unrestricted:true}|null|undefined;

export interface ConvoCompletionRequestCtx{
    requestContext:Context;
    flat:FlatConvoConversation;
    completionService?:ConvoCompletionService<any,any>;
    result:ConvoCompletionMessage[];
    error?:any;
    success:boolean;
}

export interface ConvoHonoRoutesOptions
{
    completionTimeoutMs?:number;
    enableLogging?:boolean;
    dbMap?:ConvoDbInstanceMap;
    
    onCompletion?:(requestCtx:ConvoCompletionRequestCtx)=>void;

    beforeComplete?:(requestCtx:Context,service:ConvoCompletionService<any,any>,input:any,flat:FlatConvoConversationBase)=>void|Promise<void>;
    afterComplete?:(requestCtx:Context,service:ConvoCompletionService<any,any>,output:any,input:any,flat:FlatConvoConversationBase)=>void|Promise<void>;

    completionCtx?:ConvoCompletionCtx;

    getUsage?:(ctx:Context)=>ConvoTokenQuota|undefined|Promise<ConvoTokenQuota|undefined>;

    /**
     * If true a mock route will be added for demoing purposes
     */
    enableMockRoute?:boolean;

    /**
     * Returns the identity of the user calling a database route. Authentication is expected to be
     * handled by the host application, for example using Hono middleware. If not defined or if
     * null or undefined is returned database routes respond with a 401 unless `disableDbAuth` is true.
     */
    getDbIdentity?:(c:Context,db:ConvoDb)=>ConvoDbIdentity|Promise<ConvoDbIdentity>;

    /**
     * If true database routes are given unrestricted access to databases. Only use for trusted
     * environments such as local development.
     */
    disableDbAuth?:boolean;

    dbParamPrefix?:string;

    dbParamPrefixSep?:string;
}

const isValidDbName=(name:string):boolean=>{
    return !name.includes('/') && !name.includes('\\') && !name.includes('..') && !name.includes(':');
}

export const getConvoHonoRoutes=({
    completionTimeoutMs=minuteMs*30,
    enableLogging,
    dbMap,
    onCompletion,
    beforeComplete,
    afterComplete,
    completionCtx,
    getUsage,
    getDbIdentity,
    disableDbAuth=false,
    dbParamPrefix,
    dbParamPrefixSep='-'
}:ConvoHonoRoutesOptions={})=>{
    const convoModelServiceMap:Record<string,ConvoCompletionServiceAndModel[]>={};

    const routes=new Hono();

    let modelCache:ConvoModelInfo[]|undefined;

    if(enableLogging){
        const customLogger=(message:string,...rest:string[])=>{
            console.log(message,...rest)
        }
        routes.use(logger(customLogger));
    }

    /**
     * Creates a cancel token that is canceled when the request is aborted or the completion
     * timeout is reached
     */
    const createRequestCancelToken=(c:Context):CancelToken=>{
        const cancelToken=new CancelToken();
        const signal=c.req.raw.signal;
        if(signal.aborted){
            cancelToken.cancelNow();
        }else{
            signal.addEventListener('abort',cancelToken.cancelNow,{once:true});
        }
        cancelToken.cancelAfter(completionTimeoutMs);
        return cancelToken;
    }
    

    routes.get('/models',async (c)=>{
        
        if(modelCache){
            return c.json(modelCache);
        }

        await initConvoHonoAsync();

        const services=convoCompletionService.all();
        const models:ConvoModelInfo[]=[];

        for(const s of services){
            if(!s.getModelsAsync){
                continue;
            }
            const ms=await getConvoCompletionServiceModelsAsync(s);
            if(ms.length){
                models.push(...ms);
            }
        }

        models.sort((a,b)=>(b.priority??0)-(a.priority??0));

        modelCache=models;

        return c.json(models);
    });

    routes.get('/completion/support/:modelName',async (c)=>{

        await initConvoHonoAsync();

        const services=convoCompletionService.all();

        const name=c.req.param('modelName');

        const support:ConvoCompletionServiceFeatureSupport={};
        for(const ser of services){
            const s=await ser.getSupportAsync?.(name);
            if(s){
                for(const e in s){
                    const v=(s as any)[e];
                    if(v===true){
                        (support as any)[e]=true;
                    }
                }
            }
        }

        return c.json(support,200);
    });

    routes.post('/completion',timeout(completionTimeoutMs),async (c)=>{
        return completeAsync(c,true,completionCtx) as any;
    });

    routes.post('/completion/stream',timeout(completionTimeoutMs),(c)=>{
        return streamSSE(c,async stream=>{
            let mid='';
            const cancelToken=createRequestCancelToken(c);
            stream.onAbort(cancelToken.cancelNow);
            const result=await completeAsync(c,false,{
                ...completionCtx,
                cancelToken,
                onChunk:async (_service,chunk)=>{
                    if(cancelToken.isCanceled){
                        return;
                    }
                    mid=chunk.mid;
                    await stream.writeSSE({
                        event:'chunk',
                        id:chunk.id,
                        data:JSON.stringify(chunk)
                    })
                }
            });
            const id=uuid();
            await stream.writeSSE({
                event:'complete',
                id,
                data:JSON.stringify({
                    id,
                    mid:mid||uuid(),
                    type:'completion',
                    completion:result as ConvoCompletionMessage[],
                } satisfies ConvoCompletionChunk),
            })
        });
    });

    const completeAsync=async (c:Context,returnJson:boolean,ctx?:ConvoCompletionCtx<any,any>)=>{

        await initConvoHonoAsync();

        const flat:FlatConvoConversation=await c.req.json();

        const services=convoCompletionService.all();

        const service=(await getConvoCompletionServicesForModelAsync(flat.responseModel??convoAnyModelName,services,convoModelServiceMap))?.[0]?.service;

        const cancelToken=ctx?.cancelToken??createRequestCancelToken(c);

        try{
            const result=await completeConvoUsingCompletionServiceAsync(
                flat,
                service,
                convoConversationConverterProvider.all(),
                {
                    ...ctx,

                    cancelToken,
                    beforeComplete:beforeComplete?(service,input,flat)=>{
                        return beforeComplete(c,service,input,flat);
                    }:ctx?.beforeComplete,
                    
                    afterComplete:afterComplete?(service,output,input,flat)=>{
                        return afterComplete(c,service,output,input,flat);
                    }:ctx?.afterComplete,

                }
            );

            if(onCompletion){
                onCompletion({
                    requestContext:c,
                    flat,
                    completionService:service,
                    result,
                    success:true,
                })
            }

            return returnJson?c.json(result):result;
        }catch(error){

            if(onCompletion){
                onCompletion({
                    requestContext:c,
                    flat,
                    completionService:service,
                    result:[],
                    success:false,
                    error,
                })
            }

            if(cancelToken.isCanceled){
                return returnJson?c.json([]):[];
            }
            
            console.error('completion failed',error);
            if(!returnJson){
                throw error;
            }
            return c.json(error,500);
        }
    }

    if(getUsage){
        routes.get('/usage',async c=>{
            let usage:ConvoTokenQuota|undefined;
            if(getUsage){
                usage=await getUsage(c);
            }

            if(!usage){
                usage={
                    id:'_',
                    usage:-1,
                }
            }

            return c.json(usage);
        });
    }

    routes.post('/convert',async (c)=>{

        await initConvoHonoAsync();

        const request:ConvoHttpToInputRequest=await c.req.json();
        let inputType=request.inputType;

        if(!inputType){
            const modelService=await getConvoCompletionServiceAsync(request.flat,convoCompletionService.all());
            if(!modelService?.service){
                return c.json('Unable to find service for model',404);
            }
            inputType=modelService.service.inputType;
        }

        const result=(await convertConvoInputAsync(request.flat,inputType,convoConversationConverterProvider.all())).result
        if(!result){
            return c.json('No conversion found',404);
        }
        return c.json(result);
    });

    routes.post('/transcribe',async (c)=>{

        await initConvoHonoAsync();

        const data=await c.req.formData();
        const audio=data.get('audio');
        const requestF=data.get('request');
        if(typeof requestF !== 'string'){
            return c.json('request param request',400);
        }
        if(!(audio instanceof Blob)){
            return c.json('audio should be a blob',400);
        }
        const request=JSON.parse(requestF as string);
        request.audio=audio;

        const all=convoTranscriptionService.all();
        const support=convoTranscriptionRequestToSupportRequest(request);
        for(const s of all){
            if(!await s.canTranscribe(support)){
                continue;
            }
            const t=await s.transcribeAsync(request);
            if(t.success){
                delete t.file;
            }
            return c.json(t,t.success?200:500);
        }

        return c.json('No supported',400);
    });

    routes.post('/transcribe/support',async (c)=>{

        await initConvoHonoAsync();

        const services=convoTranscriptionService.all();

        const request=await c.req.json();

        for(const ser of services){
            if(await ser.canTranscribe(request)){
                return c.json(true);
            }

        }

        return c.json(false);
    });

    routes.post('/tts',async (c)=>{

        await initConvoHonoAsync();

        const request=await c.req.json() as ConvoTtsRequest;

        const all=convoTtsService.all();
        for(const s of all){
            if(!await s.canConvertToSpeech(request)){
                continue;
            }
            const t=await s.convertToSpeechAsync(request);
            if(t.success){
                return new Response(
                    t.tts.audio,
                    {headers:{
                        'Content-Type':t.tts.audio.type,
                    }}
                )
            }else{
                return c.json(t.error,500);
            }
        }

        return c.json('No supported',400);
    });

    routes.post('/tts/support',async (c)=>{

        await initConvoHonoAsync();

        const services=convoTtsService.all();

        const request=await c.req.json();

        for(const ser of services){
            if(await ser.canConvertToSpeech(request)){
                return c.json(true);
            }

        }

        return c.json(false);
    });

    routes.post('/embeddings',async (c)=>{

        await initConvoHonoAsync();

        const request=await c.req.json();
        const supportRequest={...request} as ConvoEmbeddingsGenerationSupportRequest;
        delete (supportRequest as any).text;

        const all=convoEmbeddingsService.all();
        for(const s of all){
            if(!await s.canGenerateEmbeddings(supportRequest)){
                continue;
            }
            const t=await s.generateEmbeddingsAsync(request);
            if(t.success){
                return c.json(t.result,200);
            }else{
                return c.json(t.error,t.statusCode);
            }
        }

        return c.json('No supported',400);
    });

    routes.post('/embeddings/support',async (c)=>{

        await initConvoHonoAsync();

        const services=convoEmbeddingsService.all();

        const request=await c.req.json();

        for(const ser of services){
            if(await ser.canGenerateEmbeddings(request)){
                return c.json(true);
            }

        }

        return c.json(false);
    });

    /**
     * Returns the database for the current request scoped to the identity of the caller. Throws
     * a 401 HTTPException if the caller has no identity.
     */
    const getDbAsync=async (c:Context):Promise<ConvoDb|undefined>=>{
        const name=(dbParamPrefix?c.req.param(dbParamPrefix)+dbParamPrefixSep:'')+c.req.param('dbName');
        if(!name || !isValidDbName(name)){
            return undefined;
        }

        await initConvoHonoAsync();

        const db=await dbMap?.getDbAsync(name);
        if(!db){
            return undefined;
        }

        if(disableDbAuth){
            return db;
        }

        const identity=await getDbIdentity?.(c,db);
        if(!identity){
            throw new HTTPException(401);
        }

        let identityPath:string;
        let chain:ConvoIdentityChainOptions|undefined;
        if(typeof identity==='object'){
            if('unrestricted' in identity){
                if(identity.unrestricted===true){
                    return db;
                }
                throw new HTTPException(401);
            }
            identityPath=identity.identityPath;
            chain=getConvoIdentityChainOptions(identity);
        }else{
            identityPath=identity;
        }

        const normalized=normalizeConvoNodePath(identityPath,'none');
        if(!normalized || normalized!==identityPath){
            throw new HTTPException(401);
        }

        return db.auth.createBoundary(identityPath,false,chain);
    }

    routes.post('/db/:dbName',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const commands=await c.req.json<ConvoDbCommand[]>();
        if(!Array.isArray(commands)){
            return c.json('Array of commands expected',400);
        }

        const result=await store.executeCommandsAsync(commands);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        for(const r of result.result){
            const blob=r.openBlob;
            if(blob && typeof (blob as ConvoDbDriverBlobStream).isBase64!=='boolean'){
                const response=new Response(blob as ReadableStream);
                r.openBlob={
                    isBase64:true,
                    value:Buffer.from(await response.arrayBuffer()).toBase64(),
                }
            }
        }

        return c.json(result.result,200);
    });

    routes.post('/db/:dbName/node/query',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const query:ConvoNodeQuery=await c.req.json();

        const result=await store.queryNodesAsync(query);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(result.result,200);
    });

    routes.get('/db/:dbName/node/:path{.*}',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        let path=c.req.param('path');
        if(!path.startsWith('/')){
            path='/'+path;
        }

        const result=await store.queryNodesAsync({steps:[{path}]})
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        if(path.includes('*')){
            return c.json(result.result,200);
        }

        const first=result.result.nodes[0];
        if(!first){
            return c.json('not found',404);
        }
        return c.json(first,200);
    });

    routes.post('/db/:dbName/node',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionInsertNode=await c.req.json();
        const result=await store.insertNodeAsync(request.node,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(result.result,200);
    });

    routes.patch('/db/:dbName/node',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionUpdateNode=await c.req.json();
        const result=await store.updateNodeAsync(request.node,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(null,201);
    });

    routes.delete('/db/:dbName/node',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionDeleteNode=await c.req.json();
        const result=await store.deleteNodeAsync(request.path,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(null,201);
    });

    routes.get('/db/:dbName/edge/:id',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const result=await store.getEdgeByIdAsync(c.req.param('id'));

        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(result.result,200);
    });

    routes.post('/db/:dbName/edge',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionInsertEdge=await c.req.json();
        const result=await store.insertEdgeAsync(request.edge,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(result.result,200);
    });

    routes.patch('/db/:dbName/edge',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionUpdateEdge=await c.req.json();
        const result=await store.updateEdgeAsync(request.update,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(null,201);
    });

    routes.delete('/db/:dbName/edge',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionDeleteEdge=await c.req.json();
        const result=await store.deleteEdgeAsync(request.id,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(null,201);
    });

    routes.get('/db/:dbName/embedding/:id',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const result=await store.getEmbeddingByIdAsync(c.req.param('id'));

        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(result.result,200);
    });

    routes.post('/db/:dbName/embedding',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionInsertEmbedding=await c.req.json();
        const result=await store.insertEmbeddingAsync(request.embedding,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(result.result,200);
    });

    routes.patch('/db/:dbName/embedding',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionUpdateEmbedding=await c.req.json();
        const result=await store.updateEmbeddingAsync(request.update,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(null,201);
    });

    routes.delete('/db/:dbName/embedding',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const request:ConvoDbActionDeleteEmbedding=await c.req.json();
        const result=await store.deleteEmbeddingAsync(request.id,request.options);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        return c.json(null,201);
    });

    routes.post('/db/:dbName/stream',timeout(completionTimeoutMs),async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const query=await c.req.json<ConvoNodeQuery>();

        return streamSSE(c,async stream=>{

            let id=0;
            let ping=0;

            const cancel=new CancelToken();
            stream.onAbort(()=>{
                cancel.cancelNow();
            });

            let writeChain=Promise.resolve();
            const writeAsync=(event:string,eventId:string,data:string)=>{
                writeChain=writeChain.then(()=>stream.writeSSE({event,id:eventId,data})).catch(ex=>{
                    console.error('Write SSE failed',ex);
                    cancel.cancelNow();
                });
                return writeChain;
            }

            const iv=setInterval(()=>{
                writeAsync('ping','p'+(ping++),'null');
            },7500);

            try{
                for await(const item of store.streamNodesAsync(query,cancel)){
                    if(cancel.isCanceled){
                        break;
                    }
                    await writeAsync('node',(id++).toString(),JSON.stringify(item satisfies ConvoNodeStreamItem<any>));
                }
            }finally{
                clearInterval(iv);
                cancel.cancelNow();
                await writeChain;
            }

        });
    });


    routes.post('/db/:dbName/blob/:path{.*}',timeout(completionTimeoutMs),async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const path='/'+c.req.param('path');

        if(!c.req.raw.body){
            return c.text('Stream body required',400);
        }

        const r=await store.writeBlobAsync(path,c.req.raw.body);

        if(r.success){
            return c.body(null,201);
        }else{
            return c.body(r.error,r.statusCode);
        }
    });

    routes.get('/db/:dbName/blob/:path{.*}',timeout(completionTimeoutMs),async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const path='/'+c.req.param('path');

        const r=await store.openBlobAsync(path);

        if(!r.success){
            return c.text(r.error,r.statusCode);
        }
        c.header('Content-Type',getContentType(path));
        return c.body(r.result,200);
    });

    return routes;
}
