import { completeConvoUsingCompletionServiceAsync, convertConvoInputAsync, convoAnyModelName, ConvoCompletionChunk, ConvoCompletionCtx, ConvoCompletionMessage, ConvoCompletionService, convoCompletionService, ConvoCompletionServiceAndModel, ConvoCompletionServiceFeatureSupport, convoConversationConverterProvider, ConvoDb, ConvoDbActionDeleteEdge, ConvoDbActionDeleteEmbedding, ConvoDbActionDeleteNode, ConvoDbActionInsertEdge, ConvoDbActionInsertEmbedding, ConvoDbActionInsertNode, ConvoDbActionUpdateEdge, ConvoDbActionUpdateEmbedding, ConvoDbActionUpdateNode, ConvoDbCommand, ConvoDbDriverBlobStream, ConvoDbInstanceMap, ConvoEmbeddingsGenerationSupportRequest, convoEmbeddingsService, type ConvoHttpToInputRequest, type ConvoModelInfo, ConvoNodeQuery, ConvoNodeStreamItem, convoTranscriptionRequestToSupportRequest, convoTranscriptionService, ConvoTtsRequest, convoTtsService, type FlatConvoConversation, FlatConvoConversationBase, getConvoCompletionServiceAsync, getConvoCompletionServiceModelsAsync, getConvoCompletionServicesForModelAsync } from "@convo-lang/convo-lang";
import { CancelToken, getContentType, minuteMs, uuid } from "@iyio/common";
import { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { decode } from "hono/jwt";
import { logger } from 'hono/logger';
import { streamSSE } from 'hono/streaming';
import { timeout } from 'hono/timeout';
import z from "zod";
import { initConvoHonoAsync } from "./convo-lang-hono-init.js";
import { JwtVerifier } from "./JwtVerifiery.js";

export const ConvoTokenQuotaScheme=z.object({
    id:z.string(),
    usage:z.number(),
    cap:z.number().optional(),
})
export type ConvoTokenQuota=z.infer<typeof ConvoTokenQuotaScheme>;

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

    disableDbAuth?:boolean;

    requireSignIn?:boolean;

    dbParamPrefix?:string;

    dbParamPrefixSep?:string;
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
    disableDbAuth=false,
    requireSignIn,
    dbParamPrefix,
    dbParamPrefixSep='-'
}:ConvoHonoRoutesOptions={})=>{
    const convoModelServiceMap:Record<string,ConvoCompletionServiceAndModel[]>={};

    const routes=new Hono();
    const jwtVerifier=new JwtVerifier();

    let modelCache:ConvoModelInfo[]|undefined;

    if(enableLogging){
        const customLogger=(message:string,...rest:string[])=>{
            console.log(message,...rest)
        }
        routes.use(logger(customLogger));
    }

    const verifySignedIn=async (c:Context)=>{

        let token=c.req.header('Authorization');
        if(token?.startsWith('Bearer')){
            token=token.substring(6).trim();
        }
        if(!token){
            throw new HTTPException(401);
        }
        const decoded=decode(token);
        const dbName=decoded.payload['dbName'];
        if(typeof dbName!=='string'){
            throw new HTTPException(401);
        }

        const db=await dbMap?.getDbAsync(dbName);
        if(!db){
            throw new HTTPException(401);
        }

        return await jwtVerifier.getDbTokenAsync(c,db);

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

        if(requireSignIn){
            await verifySignedIn(c);
        }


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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

        const services=convoEmbeddingsService.all();

        const request=await c.req.json();

        for(const ser of services){
            if(await ser.canGenerateEmbeddings(request)){
                return c.json(true);
            }

        }

        return c.json(false);
    });

    const getDbAsync=async (c:Context):Promise<ConvoDb|undefined>=>{
        const name=(dbParamPrefix?c.req.param(dbParamPrefix)+dbParamPrefixSep:'')+c.req.param('dbName');
        if(!name){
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

        const token=await jwtVerifier.getDbTokenAsync(c,db);

        return db.auth.createBoundary(token.identityPath);
    }

    const allowedCalls:string[]=[
        '/bin/create-otp-url',
        '/bin/sign-in-email-password',
        '/bin/sign-in-otp',
        '/bin/verify-otp-token',
    ]

    const isAuthAllowedQuery=(query:ConvoNodeQuery<any>):boolean=>{
        if(query.steps.length!==1){
            return false;
        }
        const step=query.steps[0];
        if(!step){
            return false;
        }

        return (step.path && step.call && Object.keys(step).length===2 && allowedCalls.includes(step.path))?true:false;
    }

    routes.post('/db/:dbName',async (c)=>{

        const store=await getDbAsync(c);
        if(!store){
            return c.json('No database found by name',404);
        }

        const commands=await c.req.json<ConvoDbCommand[]>();

        if(requireSignIn){
            for(const cmd of commands){
                const query=cmd.queryNodes?.query;
                if(Object.keys(cmd).length>1 || !query || !isAuthAllowedQuery(query)){
                    await verifySignedIn(c);
                    break;
                }
            }
        }


        const result=await store.executeCommandsAsync(commands);
        
        if(!result.success){
            return c.json(result.error,result.statusCode);
        }

        for(const r of result.result){
            if(typeof (r.openBlob as ConvoDbDriverBlobStream)?.isBase64 !== 'boolean'){
                const stream=r.openBlob as ReadableStream;
                const response=new Response(stream);
                const b64=Buffer.from(await response.arrayBuffer()).toBase64();
                r.openBlob={
                    isBase64:true,
                    value:b64
                }
            }
        }

        return c.json(result.result,200);
    });

    routes.post('/db/:dbName/node/query',async (c)=>{

        try{

            const store=await getDbAsync(c);
            if(!store){
                return c.json('No database found by name',404);
            }

            const query:ConvoNodeQuery=await c.req.json();

            if(requireSignIn && !isAuthAllowedQuery(query)){
                await verifySignedIn(c);
            }

            const result=await store.queryNodesAsync(query);
            
            if(!result.success){
                return c.json(result.error,result.statusCode);
            }

            return c.json(result.result,200);
        }catch(ex){
            return c.json(ex,500);
        }
    });

    routes.get('/db/:dbName/node/:path{.*}',async (c)=>{

        const store=await getDbAsync(c);

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(path.endsWith('*')){
            const first=result.result.nodes[0];
            if(!first){
                return c.json('not found',404);
            }
            return c.json(first,200);
        }else{
            return c.json(result.result,200);
        }
    });

    routes.post('/db/:dbName/node',async (c)=>{

        const store=await getDbAsync(c);

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        if(requireSignIn){
            await verifySignedIn(c);
        }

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

        return streamSSE(c,async stream=>{

            let id=0;
            let ping=0;

            const store=await getDbAsync(c);

            if(requireSignIn){
                await verifySignedIn(c);
            }
            
            if(!store){
                const item:ConvoNodeStreamItem<any>={
                    type:'error',
                    error:'Database not found by name',
                    statusCode:404
                }
                await stream.writeSSE({
                    event:'node',
                    id:(id++).toString(),
                    data:JSON.stringify(item),
                });
                return;
            }

            const query=await c.req.json<ConvoNodeQuery>();

            let queue:ConvoNodeStreamItem<any>[]=[];
            let isWriting=false;
            const flushQueueAsync=async ()=>{
                if(queue.length){
                    return;
                }
                const q=queue;
                queue=[];
                for(const item of q){
                    await stream.writeSSE({
                        event:'node',
                        id:(id++).toString(),
                        data:JSON.stringify(item)
                    });
                }
            }
            const iv=setInterval(async ()=>{
                if(isWriting){
                    return;
                }
                isWriting=true;
                try{
                    await stream.writeSSE({
                        event:'ping',
                        id:'p'+(ping++),
                        data:'null'
                    });
                    if(queue.length){
                        await flushQueueAsync();
                    }
                }catch(ex){
                    console.error('Write SSE ping failed',ex);    
                }finally{
                    isWriting=false;
                }
            },7500);
            try{
                const cancel=new CancelToken();
                stream.onAbort(()=>{
                    cancel.cancelNow();
                });
                if(cancel.isCanceled){
                    return;
                }


                for await(const item of store.streamNodesAsync(query,cancel)){
                    if(isWriting){
                        queue.push(item);
                    }else{
                        isWriting=true;
                        try{
                            await stream.writeSSE({
                                event:'node',
                                id:(id++).toString(),
                                data:JSON.stringify(item)
                            });
                            if(queue.length){
                                await flushQueueAsync();
                            }
                        }finally{
                            isWriting=false;
                        }
                    }
                    if(cancel.isCanceled){
                        break;
                    }
                }
            }finally{
                clearInterval(iv);
            }

        });
    });


    routes.post('/db/:dbName/blob/:path{.*}',timeout(completionTimeoutMs),async (c)=>{

        const store=await getDbAsync(c);

        let permissionFrom:string|undefined=c.req.query('permissionFrom');

        if(requireSignIn){
            const token=await verifySignedIn(c);
            permissionFrom=token.identityPath;
        }

        if(!store){
            return c.json('No database found by name',404);
        }

        const path='/'+c.req.param('path');

        if(!c.req.raw.body){
            return c.text('Stream body required',400);
        }

        const r=await store.writeBlobAsync(path,c.req.raw.body,permissionFrom);

        if(r.success){
            return c.body(null,201);
        }else{
            return c.body(r.error,r.statusCode);
        }
    });

    routes.get('/db/:dbName/blob/:path{.*}',timeout(completionTimeoutMs),async (c)=>{


        const store=await getDbAsync(c);

        let permissionFrom:string|undefined=c.req.query('permissionFrom');

        if(requireSignIn){
            const token=await verifySignedIn(c);
            permissionFrom=token.identityPath;
        }

        if(!store){
            return c.json('No database found by name',404);
        }

        const path='/'+c.req.param('path');

        const r=await store.openBlobAsync(path,permissionFrom);

        if(!r.success){
            return c.text(r.error,r.statusCode);
        }
        c.header('Content-Type',getContentType(path));
        return c.body(r.result,200);
    });

    return routes;
}
