import { allConvoStepStages, callConvoDbDriverCmdAsync, Conversation, ConversationOptions, ConvoDb, ConvoDbAuthManager, ConvoDbCommand, ConvoDbCommandResult, ConvoDbDriver, ConvoDbDriverPathsResult, ConvoDbFunction, ConvoEmbeddingsGenerationRequest, ConvoEmbeddingsGenerationResult, ConvoEmbeddingsService, ConvoIdentityChainOptions, ConvoNode, ConvoNodeEdge, ConvoNodeEdgeQuery, ConvoNodeEdgeQueryResult, ConvoNodeEdgeUpdate, ConvoNodeEmbedding, ConvoNodeEmbeddingQuery, ConvoNodeEmbeddingQueryResult, ConvoNodeEmbeddingUpdate, ConvoNodeKeySelection, ConvoNodeOrderBy, ConvoNodePermissionType, ConvoNodeQuery, ConvoNodeQueryResult, ConvoNodeStreamItem, ConvoNodeStreamItemType, ConvoNodeUpdate, ConvoNodeWatchCondition, ConvoStepStage, createConvoDbFunctionExecutionContextAsync, defaultConvoNodeEdgeQueryLimit, defaultConvoNodeQueryLimit, DeleteConvoNodeEdgeOptions, DeleteConvoNodeEmbeddingOptions, DeleteConvoNodeOptions, executeConvoDbFunction, getConvoIdentityChainOptions, getDefaultMockConvoEmbeddingsService, InsertConvoNodeEdgeOptions, InsertConvoNodeEmbeddingOptions, InsertConvoNodeOptions, isConvoNodePermissionGranted, maxConvoNodeQueryLimit, normalizeConvoNodePath, PromiseResultType, PromiseResultTypeVoid, ResultType, ResultTypeError, StatusCode, UpdateConvoNodeEdgeOptions, UpdateConvoNodeEmbeddingOptions, UpdateConvoNodeOptions, validateConvoNodeQuery } from "@convo-lang/convo-lang";
import { aryRemoveItem, CancelToken, DisposeCallback, getErrorMessage, getValueByPath, strHashBase64 } from "@iyio/common";
import z, { ZodType } from "zod";
import { IdentityChainResolver } from "./identity-chain.js";
import { createJsonQueryPathMatcher, getJsonQueryPathAncestors, normalizeJsonQueryStepPath } from "./json-query.js";



const QueryTraversalStateSchema=z.object({

    /**
     * Current step number
     */
    step:z.number(),

    stepStage:z.enum(allConvoStepStages),

    /**
     * If true the first defined stage of the current step is being evaluated.
     */
    initState:z.boolean().optional(),

    /**
     * Used by ConvoDbFunctions as a next token.
     */
    fnNextToken:z.string().optional(),

    /**
     * The index in paths that is currently getting loaded and written to the stream. If undefined
     * traversal is in progress and nodes are not being written.
     */
    flushIndex:z.number().int().optional(),

    /**
     * Total number of nodes scanned.
     */
    scanCount:z.number().int(),

    /**
     * Number of nodes returned by query so far
     */
    returnedCount:z.number(),
    /**
     * Paths of current nodes
     */
    paths:z.string().array(),

    /**
     * Remaining number of nodes to skip
     */
    skip:z.number().optional(),

    error:z.string().optional(),

    errorCode:z.number().optional(),
});

type QueryTraversalState=z.infer<typeof QueryTraversalStateSchema>;

type IteratePathsAsync=(getPaths:(offset:number,nextToken:string|undefined)=>PromiseResultType<ConvoDbDriverPathsResult>)=>PromiseResultType<string[]>;

export interface BaseConvoDbOptions
{
    /**
     * embeddings service to use for generating embeddings
     */
    embeddingsService?:ConvoEmbeddingsService;

    /**
     * Default options for generating embeddings
     */
    embeddingOptions?:Partial<Omit<ConvoEmbeddingsGenerationRequest,'text'>>;

    /**
     * Options used to create Conversation instances for natural language processing
     */
    convoOptions?:ConversationOptions;

    /**
     * Name of the database
     */
    name:string;

    /**
     * If true query steps with a `call` are allowed to execute ConvoDbFunctions. When false queries
     * containing a `call` step return a 403 error.
     * @default false
     */
    enableFunctions?:boolean;

    /**
     * If true Convo-Lang stored in the database can be executed. This includes embedding
     * instructions and ConvoDbFunctions using the `convo` format. When false inserting or updating
     * embeddings with instructions returns a 400 error.
     * @default false
     */
    enableConvoExecution?:boolean;

    /**
     * Secret used to sign query next tokens. If not defined a random secret is generated per
     * instance and next tokens become invalid when the instance is recreated. Define a shared
     * secret when running multiple instances behind a load balancer.
     */
    nextTokenSecret?:string;
}



export abstract class BaseConvoDb implements ConvoDb
{
    protected embeddingsService?:ConvoEmbeddingsService;
    protected embeddingOptions?:Partial<Omit<ConvoEmbeddingsGenerationRequest,'text'>>;
    protected convoOptions?:ConversationOptions;

    public readonly auth:ConvoDbAuthManager;

    public readonly dbName:string;

    public readonly enableFunctions:boolean;

    public readonly enableConvoExecution:boolean;

    private readonly nextTokenSecret?:string;

    public constructor({
        embeddingsService,
        embeddingOptions,
        convoOptions,
        name,
        enableFunctions=false,
        enableConvoExecution=false,
        nextTokenSecret,
    }:BaseConvoDbOptions)
    {
        this.embeddingsService=embeddingsService;
        this.embeddingOptions=embeddingOptions;
        this.convoOptions=convoOptions;
        this.dbName=name;
        this.enableFunctions=enableFunctions;
        this.enableConvoExecution=enableConvoExecution;
        this.nextTokenSecret=nextTokenSecret;
        this.auth=new ConvoDbAuthManager(this);
    }

    
    private initPromise?:PromiseResultTypeVoid;

    public initAsync():PromiseResultTypeVoid
    {
        return this.initPromise??(this.initPromise=(async ()=>{
            try{
                return await this._initAsync();
            }catch(ex){
                return {
                    success:false,
                    error:`Database initialization error: ${getErrorMessage(ex)}`,
                    statusCode:500
                }
            }
        })());
    }

    protected _initAsync():PromiseResultTypeVoid
    {
        return Promise.resolve({
            success:true,
        })
    }

    private _isDisposed=false;
    public get isDisposed(){return this._isDisposed}
    public dispose()
    {
        if(this._isDisposed){
            return;
        }
        this._isDisposed=true;
        try{
            this._dispose();
        }catch(ex){
            console.error('Dispose database failed',ex);
        }
    }

    protected _dispose()
    {
        // do nothing
    }



    abstract readonly _driver: ConvoDbDriver;

    protected loggingEnabled=false;

    public enableLogging()
    {
        this.loggingEnabled=true;
    }

    /**
     * Creates a resolver used to lazily build the chained identities of `identityPath`
     */
    protected createIdentityChainResolver(identityPath:string,chain?:ConvoIdentityChainOptions):IdentityChainResolver
    {
        return new IdentityChainResolver({
            driver:this._driver,
            identityPath,
            identityCollection:chain?.identityCollection,
            disableDbIdentityChaining:chain?.disableDbIdentityChaining,
        });
    }

    private nextTokenKeyPromise?:Promise<CryptoKey>;

    private getNextTokenKeyAsync():Promise<CryptoKey>
    {
        return this.nextTokenKeyPromise??(this.nextTokenKeyPromise=globalThis.crypto.subtle.importKey(
            'raw',
            this.nextTokenSecret?
                new TextEncoder().encode(this.nextTokenSecret)
            :
                globalThis.crypto.getRandomValues(new Uint8Array(32)),
            {name:'HMAC',hash:'SHA-256'},
            false,
            ['sign','verify'],
        ));
    }

    /**
     * Signs the traversal state of a query. The returned token is bound to the query it was
     * created for.
     */
    protected async signNextTokenAsync(state:QueryTraversalState,query:ConvoNodeQuery<any>):Promise<string>
    {
        const payload=new TextEncoder().encode(JSON.stringify({q:getQueryHash(query),s:state}));
        const sig=await globalThis.crypto.subtle.sign('HMAC',await this.getNextTokenKeyAsync(),payload);
        return `${bytesToBase64Url(payload)}.${bytesToBase64Url(new Uint8Array(sig))}`;
    }

    /**
     * Verifies and parses a signed next token. If `token` is empty a new initial traversal state is
     * returned.
     */
    protected async parseNextTokenAsync(token:string|null|undefined,query:ConvoNodeQuery<any>):PromiseResultType<QueryTraversalState>
    {
        if(!token){
            return {
                success:true,
                result:createInitialTraversalState(),
            }
        }

        const invalid:ResultTypeError={
            success:false,
            error:'Invalid nextToken',
            statusCode:400,
        };

        try{
            const parts=token.split('.');
            const payloadB64=parts[0];
            const sigB64=parts[1];
            if(parts.length!==2 || !payloadB64 || !sigB64){
                return invalid;
            }

            const payload=base64UrlToBytes(payloadB64);
            const valid=await globalThis.crypto.subtle.verify(
                'HMAC',
                await this.getNextTokenKeyAsync(),
                base64UrlToBytes(sigB64),
                payload
            );
            if(!valid){
                return invalid;
            }

            const value=JSON.parse(new TextDecoder().decode(payload));
            if(value?.q!==getQueryHash(query)){
                return {
                    success:false,
                    error:'nextToken does not match query',
                    statusCode:400,
                }
            }

            const parsed=QueryTraversalStateSchema.safeParse(value.s);
            if(parsed.error){
                return {
                    success:false,
                    error:parsed.error.message,
                    statusCode:400,
                }
            }

            const state=parsed.data;
            const badPath=normalizationPaths(state.paths);
            if(badPath){
                return {
                    success:false,
                    error:`Invalid path - ${badPath}`,
                    statusCode:400,
                }
            }

            return {
                success:true,
                result:state,
            }

        }catch(ex){
            return {
                success:false,
                error:`Invalid token format - ${getErrorMessage(ex)}`,
                statusCode:400,
            }
        }
    }

    
    public async readBlobStringAsync(path:string,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<string|undefined>
    {
        const r=await this.openBlobAsync(path,permissionFrom,chain);
        if(!r.success){
            if(r.statusCode===404){
                return {
                    success:true,
                    result:undefined,
                }
            }else{
                return r;
            }
        }

        try{
            const response=new Response(r.result);
            return {
                success:true,
                result:await response.text(),
            }
        }catch(ex){
            return {
                success:false,
                error:getErrorMessage(ex),
                statusCode:500,
            }
        }
    }
    /**
     * Opens a read stream to the given node path. If no blob exists at the path a 404 is returned.
     */
    public async openBlobAsync(path:string,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<ReadableStream>
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        const p=normalizeConvoNodePath(path,'none');
        if(!p){
            return {
                success:false,
                error:'Invalid path',
                statusCode:400,
            }
        }

        if(permissionFrom){
            const permission=await this.checkNodePermissionAsync(
                permissionFrom,
                p,
                ConvoNodePermissionType.read,
                false,
                chain,
            );
            if(!permission.success){
                return permission;
            }
        }

        return await this._driver.openBlobAsync(p);
    }

    /**
     * Writes a blob to the given location
     */
    public async writeBlobAsync(path:string,blob:string|Blob|ReadableStream|null,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        const p=normalizeConvoNodePath(path,'none');
        if(!p){
            return {
                success:false,
                error:'Invalid path',
                statusCode:400,
            }
        }

        if(permissionFrom){
            const permission=await this.checkNodePermissionAsync(
                permissionFrom,
                p,
                ConvoNodePermissionType.write,
                false,
                chain,
            );
            if(!permission.success){
                return permission;
            }
        }

        return await this._driver.writeBlobAsync(p,blob);
    }

    /**
     * Returns true if a blob exists at the given location. Read permission is required for the given path.
     */
    public async hasBlobAsync(path:string,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<boolean>
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        const p=normalizeConvoNodePath(path,'none');
        if(!p){
            return {
                success:false,
                error:'Invalid path',
                statusCode:400,
            }
        }

        if(permissionFrom){
            const permission=await this.checkNodePermissionAsync(
                permissionFrom,
                p,
                ConvoNodePermissionType.read,
                false,
                chain,
            );
            if(!permission.success){
                return permission;
            }
        }

        return await this._driver.hasBlobAsync(p);
    }

    public async callFunctionAsync<T extends Record<string,any>=Record<string,any>>(path:string,args:Record<string,any>,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<T|undefined>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const r=await this.callFunctionReturnNodeAsync(path,args,permissionFrom,chain);
        if(!r.success){
            return r;
        }
        return {
            success:true,
            result:r.result?.data as T|undefined,
        }
    }

    public async callFunctionWithSchemaAsync<TInput,TOutput>(inputSchema:ZodType<TInput>,outputSchema:ZodType<TOutput>,path:string,args:TInput,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<TOutput>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const inputParsed=inputSchema.safeParse(args);
        if(inputParsed.error){
            return {
                success:false,
                error:inputParsed.error.message,
                statusCode:400
            }
        }

        const r=await this.callFunctionReturnValueAsync(path,inputParsed.data as any,permissionFrom,chain);
        if(!r.success){
            return r;
        }

        const outputParsed=outputSchema.safeParse(r.result);
        if(outputParsed.error){
            return {
                success:false,
                error:outputParsed.error.message,
                statusCode:500,
            }
        }

        return {
            success:true,
            result:outputParsed.data,
        }
    }


    public async callFunctionReturnValueAsync<T extends Record<string,any>=Record<string,any>>(path:string,args:Record<string,any>,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<T>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const r=await this.callFunctionReturnNodeAsync(path,args,permissionFrom,chain);
        if(!r.success){
            return r;
        }
        const data=r.result?.data;
        if(!data){
            return {
                success:false,
                error:'Called function did not return a value',
                statusCode:500,
            }
        }

        return {
            success:true,
            result:data as T,
        }
    }

    
    public async callFunctionReturnNodeAsync(path:string,args:Record<string,any>,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<ConvoNode|undefined>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const r=await this.queryNodesAsync({
            steps:[{path,call:{args}}],
            limit:1,
            permissionFrom,
            ...getConvoIdentityChainOptions(chain),
        });
        if(!r.success){
            return r;
        }
        const node=r.result.nodes[0];
        return {
            success:true,
            result:node,
        }
    }

    public async queryNodesAsync<TKeys extends ConvoNodeKeySelection=undefined>(
        query:ConvoNodeQuery<TKeys>
    ):PromiseResultType<ConvoNodeQueryResult<
        TKeys extends null|undefined ?
            keyof ConvoNode
        :TKeys extends "*"?
            keyof ConvoNode
        :TKeys extends keyof ConvoNode?
            TKeys
        :TKeys extends (infer U)[]?
            "*" extends U?
                keyof ConvoNode
            :
                Exclude<U,"*"|null|undefined> & keyof ConvoNode
        :
            keyof ConvoNode
    >>{
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const stateResult=await this.parseNextTokenAsync(query.nextToken,query);
        if(!stateResult.success){
            return stateResult;
        }
        const state=stateResult.result;

        const nodes:any[]=[];
        const limit=Math.min(query.limit??defaultConvoNodeQueryLimit,maxConvoNodeQueryLimit)+state.returnedCount;
        const limitedQuery:ConvoNodeQuery<TKeys>={
            ...query,
            limit,
            watch:false,
        };

        streamLoop: for await(const item of this._streamNodesAsync<TKeys>(limitedQuery,stateResult)){
            switch(item.type){

                case 'node':
                    nodes.push(item.node);
                    if(nodes.length>=limit){
                        break streamLoop;
                    }
                    break;

                case 'error':
                    return {
                        success:false,
                        error:item.error,
                        statusCode:item.statusCode,
                    }

                case 'flush':
                case 'ping':
                case 'end':
                    break;

                case 'node-insert':
                case 'node-update':
                case 'node-delete':
                case 'watch-start':
                    return {
                        success:false,
                        error:`Unsupported command for non-streaming query - ${item.type}`,
                        statusCode:500,
                    }

                default:
                    return {
                        success:false,
                        error:`Unknown stream item type - ${(item as any).type}`,
                        statusCode:500,
                    }
            }
        }

        const isComplete=state.error!==undefined || (!query.steps[state.step] && state.flushIndex===undefined);

        return {
            success:true,
            result:{
                nodes,
                nextToken:isComplete?undefined:await this.signNextTokenAsync(state,query),
            }
        };
    }

    public async getNodeByPathAsync(path:string,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<ConvoNode|undefined>
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        const p=normalizeConvoNodePath(path,'end');
        if(!p){
            return {
                success:false,
                error:`Invalid node path: ${path}`,
                statusCode:400,
            }
        }
        
        const r=await this.queryNodesAsync({
            steps:[{path:p}],
            limit:1,
            permissionFrom,
            permissionRequired:ConvoNodePermissionType.read,
            ...getConvoIdentityChainOptions(chain),
        });
        if(!r.success){
            return r;
        }
        return {
            success:true,
            result:r.result.nodes[0],
        }
    }

    public async requireNodeByPathAsync(path:string,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<ConvoNode>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const node=await this.getNodeByPathAsync(path,permissionFrom,chain);
        if(!node.success){
            return node;
        }
        if(!node.result){
            return {
                success:false,
                error:`Node not found by path: ${path}`,
                statusCode:404,
            }
        }
        return node as ResultType<ConvoNode>;
    }

    protected getBatchSize(query:ConvoNodeQuery<any>):number
    {
        return defaultConvoNodeQueryLimit+1;
    }

    public streamNodesAsync<TKeys extends ConvoNodeKeySelection=undefined>(
        query:ConvoNodeQuery<TKeys>,
        cancel?:CancelToken
    ):AsyncIterableIterator<ConvoNodeStreamItem<
        TKeys extends null|undefined ?
            keyof ConvoNode
        :TKeys extends "*"?
            keyof ConvoNode
        :TKeys extends keyof ConvoNode?
            TKeys
        :TKeys extends (infer U)[]?
            "*" extends U?
                keyof ConvoNode
            :
                Exclude<U,"*"|null|undefined> & keyof ConvoNode
        :
            keyof ConvoNode
    >>{
        return this._streamNodesAsync(query,undefined,cancel);
    }

    /**
     * Selects the paths `permissionFrom` has `permissionRequired` access to. Paths are first selected
     * using direct grants. If access to any path would be denied, or the full node store is being
     * scanned, chained identities of `permissionFrom` are lazily built and used to select additional
     * paths. Identity collection chains are evaluated before database chains.
     */
    protected async selectPermittedPathsAsync(
        permissionFrom:string,
        permissionRequired:ConvoNodePermissionType,
        stagePaths:string[]|null,
        orderBy:ConvoNodeOrderBy[],
        batchSize:number,
        resolver:IdentityChainResolver,
        iteratePathsAsync:IteratePathsAsync,
    ):PromiseResultType<string[]>{
        const r=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForPermissionAsync({
            permissionFrom,
            permissionRequired,
        },stagePaths,orderBy,batchSize,offset,nextToken));
        if(!r.success){
            return r;
        }
        if( permissionRequired===ConvoNodePermissionType.none ||
            resolver.isDisabled ||
            (stagePaths && r.result.length>=stagePaths.length)
        ){
            return r;
        }

        const allowed=new Set(r.result);
        const sizeBefore=allowed.size;
        const getDenied=()=>stagePaths?stagePaths.filter(p=>!allowed.has(p)):null;

        // identity collection chains
        const targets=await resolver.getCollectionGrantTargetsAsync();
        if(!targets.success){
            return targets;
        }
        if(targets.result.length){
            let candidates=getDenied();
            if(!candidates){
                candidates=[];
                for(const target of targets.result){
                    const glob=target==='/'?'/**':`${target}/**`;
                    const tr=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForPathAsync({
                        path:glob,
                    },null,orderBy,batchSize,offset,nextToken));
                    if(!tr.success){
                        return tr;
                    }
                    candidates.push(...tr.result);
                }
            }
            for(const path of candidates){
                if(allowed.has(path)){
                    continue;
                }
                const grant=await resolver.getCollectionPermissionAsync(path);
                if(!grant.success){
                    return grant;
                }
                if(isConvoNodePermissionGranted(grant.result,permissionRequired)){
                    allowed.add(path);
                }
            }
        }

        // database chains
        const dbChains=await resolver.getDbChainsAsync();
        if(!dbChains.success){
            return dbChains;
        }
        for(const [identity,mask] of dbChains.result){
            if((mask&permissionRequired)!==permissionRequired){
                continue;
            }
            const denied=getDenied();
            if(denied && !denied.length){
                break;
            }
            const cr=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForPermissionAsync({
                permissionFrom:identity,
                permissionRequired,
            },denied,orderBy,batchSize,offset,nextToken));
            if(!cr.success){
                return cr;
            }
            for(const p of cr.result){
                allowed.add(p);
            }
        }

        if(allowed.size===sizeBefore){
            return r;
        }

        if(stagePaths){
            return {
                success:true,
                result:stagePaths.filter(p=>allowed.has(p)),
            }
        }

        const sorted=await this._driver.selectNodesByPathsAsync(['path'],[...allowed],orderBy);
        if(!sorted.success){
            return sorted;
        }
        return {
            success:true,
            result:sorted.result.map(n=>n.path).filter(p=>p) as string[],
        }
    }

    private readonly watchers:Watcher[]=[];
    private async *_streamNodesAsync<TKeys extends ConvoNodeKeySelection=undefined>(
        query:ConvoNodeQuery<TKeys>,
        stateResult:ResultType<QueryTraversalState>|undefined,
        cancel:CancelToken=new CancelToken()
    ):AsyncIterableIterator<ConvoNodeStreamItem<
        TKeys extends null|undefined ?
            keyof ConvoNode
        :TKeys extends "*"?
            keyof ConvoNode
        :TKeys extends keyof ConvoNode?
            TKeys
        :TKeys extends (infer U)[]?
            "*" extends U?
                keyof ConvoNode
            :
                Exclude<U,"*"|null|undefined> & keyof ConvoNode
        :
            keyof ConvoNode
    >>{
        const init=await this.initAsync();
        if(!init.success){
            yield errorResultToConvoNodeStreamItem(init,undefined);
            return;
        }

        if(!stateResult){
            stateResult=await this.parseNextTokenAsync(query.nextToken,query);
        }
        
        if(!stateResult.success){
            yield errorResultToConvoNodeStreamItem(stateResult,undefined);
            return;
        }
        const state=stateResult.result;
        if(state.error!==undefined){
            yield {
                type:'error',
                error:state.error,
                statusCode:(state.errorCode??500) as StatusCode,
            }
            return;
        }

        const queryValidationError=validateConvoNodeQuery(query);
        if(queryValidationError){
            yield {
                type:'error',
                error:queryValidationError,
                statusCode:400,
            }
            return;
        }

        if(query.skip!==undefined && state.skip===undefined){
            state.skip=Math.max(0,query.skip);
        }
        const ob=query.orderBy??{prop:'path',direction:'asc'};
        const orderBy=Array.isArray(ob)?ob:[ob];
        const batchSize=Math.max(1,query.readBatchSize??this.getBatchSize(query));
        const limit=query.limit===undefined?Number.MAX_SAFE_INTEGER:Math.max(0,query.limit);
        const hasLimit=!(query.watch && query.limit===undefined);
        const keys=convoNodeKeySelectionToKeys(query.keys);
        if(keys!=='*' && !keys.includes('path')){
            keys.push('path');
        }

        if(hasLimit && state.returnedCount>=limit){
            yield {type:'end'}
            return;
        }

        const resolvers=new Map<string,IdentityChainResolver>();
        const getResolver=(identityPath:string):IdentityChainResolver=>{
            let resolver=resolvers.get(identityPath);
            if(!resolver){
                resolver=this.createIdentityChainResolver(identityPath,query);
                resolvers.set(identityPath,resolver);
            }
            return resolver;
        }

        const iteratePathsAsync:IteratePathsAsync=async (getPaths)=>{
            let offset=0;
            const paths:string[]=[];
            let nextToken:string|undefined;
            while(!cancel.isCanceled){
                const r=await getPaths(offset,nextToken);
                if(!r.success){
                    return r;
                }
                nextToken=r.result.nextToken;
                for(const p of r.result.paths){
                    const np=normalizeConvoNodePath(p,'none');
                    if(!np){
                        return {
                            success:false,
                            error:`Invalid node path returned from backing store - ${p}`,
                            statusCode:500,
                        }
                    }
                    paths.push(np);
                }
                offset+=r.result.paths.length;
                if(r.result.paths.length<batchSize && !r.result.nextToken){
                    break;
                }
            }

            return {
                success:true,
                result:paths,
            }
        }

        let watcher:Watcher|undefined;

        try{
            while(!cancel.isCanceled){

                if(state.flushIndex!==undefined){
                    if(query.watch && !watcher && !query.steps[state.step]){
                        const lastStep=query.steps[query.steps.length-1];
                        if(lastStep){
                            const iv=setInterval(()=>{
                                if(watcher?.next){
                                    const w=watcher.next;
                                    delete watcher.next;
                                    w('ping');
                                }
                            },60000);
                            watcher={
                                condition:{
                                    path:lastStep.path,
                                    condition:lastStep.condition,
                                    baseNodePaths:query.steps.length>1?[...state.paths]:undefined,
                                },
                                pathMatcher:lastStep.path?createJsonQueryPathMatcher(lastStep.path):undefined,
                                itemMap:{},
                                loopCount:0,
                                lastSend:0,
                                dispose:cancel.subscribe(()=>{
                                    clearInterval(iv);
                                    if(watcher){
                                        if(watcher.next){
                                            watcher.next([{type:'error'}]);
                                        }else{
                                            if(!watcher.queue){
                                                watcher.queue=[];
                                            }
                                            watcher.queue.push({type:'error'})
                                        }
                                    }
                                    watcher?.next?.([{type:'error'}]);
                                })
                            }
                            this.watchers.push(watcher);
                        }
                    }
                    while(state.flushIndex<state.paths.length){
                        const loadPaths=state.paths.slice(state.flushIndex,state.flushIndex+batchSize);
                        if(!loadPaths.length){
                            break;
                        }
                        const r=await this._driver.selectNodesByPathsAsync(keys,loadPaths,orderBy);
                        if(cancel.isCanceled){return;}

                        if(!r.success){
                            yield errorResultToConvoNodeStreamItem(r,state);
                            return;
                        }
                        const nodeMap=new Map<string,Partial<ConvoNode>>();
                        for(const node of r.result){
                            if(node.path){
                                nodeMap.set(node.path,node);
                            }
                        }
                        for(const path of loadPaths){
                            state.flushIndex++;
                            const node=nodeMap.get(path)??(watcher?.itemMap[path]?.type==='node-delete'?{path}:undefined);
                            if(!node){
                                continue;
                            }
                            if(query.permissionFrom){
                                const permission=await this.checkPermissionAsync(
                                    query.permissionFrom,
                                    path,
                                    query.permissionRequired??ConvoNodePermissionType.all,
                                    false,
                                    getResolver(query.permissionFrom),
                                );
                                if(!permission.success){
                                    if(permission.statusCode===401){
                                        continue;
                                    }
                                    yield errorResultToConvoNodeStreamItem(permission,state);
                                    return;
                                }
                            }
                            if(state.skip){
                                state.skip--;
                                continue;
                            }
                            state.returnedCount++;
                            if(watcher){
                                watcher.lastSend=Date.now();
                            }
                            yield {type:'node',node:node as any,...watcher?.itemMap[path] as any};
                            if(hasLimit && state.returnedCount>=limit){
                                yield {type:'end'}
                                return;
                            }
                            if(cancel.isCanceled){return;}
                        }
                        yield {type:'flush'}
                    }
                    state.flushIndex=undefined;
                }

                const step=query.steps[state.step];
                if(!step){

                    if(query.watch){

                        if(!watcher){
                            yield errorResultToConvoNodeStreamItem({
                                success:false,
                                error:'Watcher not initialized before flush',
                                statusCode:500,
                            },state);
                            return;
                        }

                        if(!watcher.loopCount){
                            yield {type:'watch-start'};
                        }
                        watcher.loopCount++;

                        let update:WatcherUpdate[]|'ping';
                        if(watcher.queue){
                            update=watcher.queue;
                            delete watcher.queue;
                        }else{
                            try{
                                update=await new Promise<WatcherUpdate[]|'ping'>((resolve,reject)=>{
                                    if(!watcher){
                                        reject('watcher unset');
                                        return;
                                    }
                                    watcher.next=resolve;
                                });
                            }catch(ex){
                                yield errorResultToConvoNodeStreamItem({
                                    success:false,
                                    error:getErrorMessage(ex),
                                    statusCode:500,
                                },state);
                                return;
                            }
                        }
                        if(cancel.isCanceled){return;}
                        if(update==='ping'){
                            yield {type:'ping'};
                            continue;
                        }

                        // chained identities may have changed while waiting
                        resolvers.clear();

                        let paths:string[]=[];
                        for(const i of update){
                            if(i.error){
                                yield errorResultToConvoNodeStreamItem(i.error,state);
                                return;

                            }
                            if(i.type==='error'){
                                yield errorResultToConvoNodeStreamItem({
                                    success:false,
                                    error:'Watcher error',
                                    statusCode:500,
                                },state);
                                return;
                            }
                            if(i.path){
                                paths.push(i.path);
                            }
                        }
                        const cond=watcher.condition.condition;
                        if(cond){
                            const r=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForConditionAsync({
                                condition:cond,
                            },paths,orderBy,batchSize,offset,nextToken));
                            if(!r.success){
                                yield errorResultToConvoNodeStreamItem(r,state);
                                return;
                            }
                            paths=[];
                            for(const u of update){
                                if(u.path && r.result.includes(u.path)){
                                    paths.push(u.path);
                                }
                            }
                        }
                        for(const k in watcher.itemMap){
                            delete watcher.itemMap[k];
                        }
                        for(const u of update){
                            if(u.path && paths.includes(u.path)){
                                watcher.itemMap[u.path]={type:u.type}
                            }
                        }
                        if(cancel.isCanceled){
                            return;
                        }
                        state.flushIndex=0;
                        state.paths=paths;
                        continue;
                    }else{
                        break;
                    }
                }
                let stagePaths=state.step===0 && (state.initState===true || state.initState===undefined)?null:state.paths;

                switch(state.stepStage){

                    case 'path':
                        if(step.path){
                            const p=normalizeJsonQueryStepPath(step.path);
                            if(!p){
                                yield {
                                    type:'error',
                                    error:`Invalid path - ${step.path}`,
                                    statusCode:400,
                                }
                                return;
                            }

                            const r=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForPathAsync({
                                path:p
                            },stagePaths,orderBy,batchSize,offset,nextToken));
                            if(cancel.isCanceled){return;}

                            if(!r.success){
                                yield errorResultToConvoNodeStreamItem(r,state);
                                return;
                            }
                            state.paths=stagePaths=r.result;
                        }
                        break;

                    case 'condition':
                        if(step.condition){
                            const c=step.condition;
                            const r=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForConditionAsync({
                                condition:c,
                            },stagePaths,orderBy,batchSize,offset,nextToken));
                            if(cancel.isCanceled){return;}

                            if(!r.success){
                                yield errorResultToConvoNodeStreamItem(r,state);
                                return;
                            }
                            state.paths=stagePaths=r.result;
                        }
                        break;

                    case 'permissions':
                        if(step.permissionFrom){
                            const r=await this.selectPermittedPathsAsync(
                                step.permissionFrom,
                                step.permissionRequired??ConvoNodePermissionType.all,
                                stagePaths,
                                orderBy,
                                batchSize,
                                getResolver(step.permissionFrom),
                                iteratePathsAsync,
                            );
                            if(cancel.isCanceled){return;}

                            if(!r.success){
                                yield errorResultToConvoNodeStreamItem(r,state);
                                return;
                            }
                            state.paths=stagePaths=r.result;
                        }
                        break;

                    case 'embedding':
                        if(step.embedding){
                            const e=step.embedding;
                            const r=await iteratePathsAsync((offset,nextToken)=>this._driver.selectNodePathsForEmbeddingAsync({
                                embedding:e
                            },stagePaths,orderBy,batchSize,offset,nextToken));
                            if(cancel.isCanceled){return;}

                            if(!r.success){
                                yield errorResultToConvoNodeStreamItem(r,state);
                                return;
                            }
                            state.paths=stagePaths=r.result;
                        }
                        break;

                    case 'call':
                        if(step.call){
                            if(!this.enableFunctions){
                                yield errorResultToConvoNodeStreamItem({
                                    success:false,
                                    error:'ConvoDb functions are disabled',
                                    statusCode:403,
                                },state);
                                return;
                            }
                            let fnPaths=state.paths;
                            // check permission
                            if(query.permissionFrom){
                                const r=await this.selectPermittedPathsAsync(
                                    query.permissionFrom,
                                    ConvoNodePermissionType.execute,
                                    stagePaths,
                                    orderBy,
                                    batchSize,
                                    getResolver(query.permissionFrom),
                                    iteratePathsAsync,
                                );
                                if(cancel.isCanceled){return;}

                                if(!r.success){
                                    yield errorResultToConvoNodeStreamItem(r,state);
                                    return;
                                }
                                fnPaths=r.result;
                            }
                            state.paths=stagePaths=[];
                            for(const path of fnPaths){
                                const r=await this.selectNodeByPathAsync(path,'*');
                                if(cancel.isCanceled){return;}

                                if(!r.success){
                                    yield errorResultToConvoNodeStreamItem(r,state);
                                    return;
                                }
                                const fnNode=r.result as ConvoNode|undefined;
                                if(!fnNode){
                                    continue;
                                }
                                const fn:ConvoDbFunction|undefined=fnNode.data['function'];
                                const isExecutable=fnNode.data['isExecutable'];
                                if(!fn || (typeof fn !== 'object') || isExecutable!==true){
                                    continue;
                                }
                                if(fn.format==='convo' && !this.enableConvoExecution){
                                    yield errorResultToConvoNodeStreamItem({
                                        success:false,
                                        error:'Convo-Lang execution is disabled',
                                        statusCode:403,
                                    },state);
                                    return;
                                }
                                try{
                                    const ctxResult=await createConvoDbFunctionExecutionContextAsync(
                                        true,
                                        fnNode,
                                        keys,
                                        step.call,
                                        this,
                                        query as any,
                                        step,
                                        state.paths,
                                        state.fnNextToken,
                                        cancel,
                                    );
                                    if(!ctxResult.success){
                                        yield errorResultToConvoNodeStreamItem(ctxResult,state);
                                        return;
                                    }
                                    const ctx=ctxResult.result.ctx;
                                    if(ctxResult.result.argsTypeWereParsed || ctxResult.result.mainWasCompiled){
                                        try{
                                            fn.argsTypeParsed=ctx.argsTypeParsed;
                                            fn.mainCompiled=ctx.mainCompiled;
                                            const r=await this._driver.updateNodeAsync({
                                                path:fnNode.path,
                                                data:{
                                                    ...fnNode.data,
                                                    function:{...fn}
                                                }

                                            },{});
                                            if(!r.success){
                                                console.error('Failed to stored parsed function values, but will continue execution',r.error);
                                            }
                                        }catch(ex){
                                            console.error('Failed to stored parsed function values, but will continue execution',ex);
                                        }
                                    }
                                    for await(const resultNode of executeConvoDbFunction(ctx)){
                                        state.fnNextToken=ctx.nextToken;
                                        if(cancel.isCanceled){return;}
                                        if(resultNode.type==='error'){
                                            yield errorResultToConvoNodeStreamItem({
                                                success:false,
                                                error:resultNode.error,
                                                statusCode:resultNode.statusCode
                                            },state);
                                            return;
                                        }
                                        yield resultNode;
                                        if(cancel.isCanceled){return;}
                                    }
                                    delete state.fnNextToken;
                                }catch(ex){
                                    console.error('ConvoNode execution failed',ex);
                                    yield errorResultToConvoNodeStreamItem({
                                        success:false,
                                        error:'ConvoNode execution failed',
                                        statusCode:500
                                    },state);
                                    return;
                                }
                            }
                        }
                        break;

                    case 'edge':
                        if(step.edge){
                            const e=step.edge;
                            const r=await iteratePathsAsync((offset,nextToken)=>this._driver.selectEdgeNodePathsForConditionAsync({
                                edge:e,
                                edgeDirection:step.edgeDirection??'bi',
                                edgeLimit:step.edgeLimit,
                            },stagePaths,orderBy,batchSize,offset,nextToken));
                            if(cancel.isCanceled){return;}

                            if(!r.success){
                                yield errorResultToConvoNodeStreamItem(r,state);
                                return;
                            }
                            state.paths=stagePaths=r.result;
                        }
                        break;

                    default:
                        yield {
                            type:'error',
                            error:`Unknown step stage - ${(state as any).stepStage}`,
                            statusCode:500,
                        }
                        return;

                }

                if(stagePaths!==null){
                    state.initState=false;
                }

                const nextStage=getNextStepStage(state.stepStage);
                if(nextStage===undefined){
                    state.step++;
                    state.initState=true;
                    delete state.fnNextToken;
                    state.stepStage=allConvoStepStages[0];
                    const scan=(step.edge || !query.steps[state.step] || state.step===1)?true:false;
                    if(scan){
                        state.scanCount+=state.paths.length;
                    }
                    if(query.returnAllScanned?scan:!query.steps[state.step]){
                        state.flushIndex=0;
                    }
                }else{
                    state.stepStage=nextStage;
                }

            }
        }finally{
            if(watcher){
                aryRemoveItem(this.watchers,watcher);
                watcher.dispose();
            }
        }
    }

    private triggerWatchEvent(type:Exclude<ConvoNodeStreamItemType,'error'>,nodePath:string){
        if(!this.watchers.length){
            return;
        }
        for(let i=0;i<this.watchers.length;i++){
            const w=this.watchers[i];
            if(!w){
                continue;
            }
            try{
                const c=w.condition;
                if(c.baseNodePaths && !c.baseNodePaths.includes(nodePath)){
                    continue;
                }
                if(c.path){
                    if(w.pathMatcher){
                        if(!w.pathMatcher(nodePath)){
                            continue;
                        }
                    }else if(c.path!==nodePath){
                        continue;
                    }
                }
                if(w.next){
                    const next=w.next;
                    delete w.next;
                    next([{type,path:nodePath}]);
                }else{
                    if(!w.queue){
                        w.queue=[];
                    }
                    w.queue.push({type,path:nodePath});
                }
            }catch(ex){
                console.error('ConvoDb watch trigger error',ex);
            }
        }
    }

    public getNodesByPathAsync(path:string,permissionFrom?:string,chain?:ConvoIdentityChainOptions):PromiseResultType<ConvoNodeQueryResult<keyof ConvoNode>>
    {
        return this.queryNodesAsync({
            steps:[{path}],
            permissionFrom,
            permissionRequired:ConvoNodePermissionType.read,
            ...getConvoIdentityChainOptions(chain),
        });
    }

    /**
     * Returns the permission granted by direct grant edges from `fromPath` to `toPath`. Both paths
     * must be normalized.
     */
    protected async getDirectNodePermissionAsync(fromPath:string,toPath:string):PromiseResultType<ConvoNodePermissionType>
    {
        const r=await this._driver.selectEdgesByPathsAsync(['from','to','grant'],[fromPath],getJsonQueryPathAncestors(toPath),true);
        if(!r.success){
            return r;
        }
        let grant=ConvoNodePermissionType.none;
        for(const e of r.result){
            if(e.grant){
                grant|=e.grant;
            }
        }
        return {success:true,result:grant};
    }

    public async getNodePermissionAsync(fromPath:string,toPath:string,chain?:ConvoIdentityChainOptions):PromiseResultType<ConvoNodePermissionType>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const to=normalizeConvoNodePath(toPath,'none');
        const from=normalizeConvoNodePath(fromPath,'none');
        if(to===undefined || from===undefined){
            return {
                success:true,
                result:ConvoNodePermissionType.none,
            }
        }

        const direct=await this.getDirectNodePermissionAsync(from,to);
        if(!direct.success || direct.result===ConvoNodePermissionType.all){
            return direct;
        }

        const resolver=this.createIdentityChainResolver(from,chain);
        if(resolver.isDisabled){
            return direct;
        }

        const chained=await resolver.getChainedPermissionAsync(to);
        if(!chained.success){
            return chained;
        }

        return {success:true,result:direct.result|chained.result};
    }


    public async checkNodePermissionAsync(fromPath:string,toPath:string,type:ConvoNodePermissionType,matchAny?:boolean,chain?:ConvoIdentityChainOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        return await this.checkPermissionAsync(fromPath,toPath,type,matchAny,undefined,chain);
    }

    /**
     * Checks permission using direct grants first. Chained identities are only built if permission
     * would be denied. If a resolver is provided it is used to reuse previously built chains.
     */
    protected async checkPermissionAsync(
        fromPath:string,
        toPath:string,
        type:ConvoNodePermissionType,
        matchAny:boolean|undefined,
        resolver?:IdentityChainResolver,
        chain?:ConvoIdentityChainOptions,
    ):PromiseResultTypeVoid{
        const denied:ResultTypeError={
            success:false,
            error:'Permission denied',
            statusCode:401,
        };

        const to=normalizeConvoNodePath(toPath,'none');
        const from=normalizeConvoNodePath(fromPath,'none');
        if(to===undefined || from===undefined){
            return isConvoNodePermissionGranted(ConvoNodePermissionType.none,type,matchAny)?{success:true}:denied;
        }

        const direct=await this.getDirectNodePermissionAsync(from,to);
        if(!direct.success){
            return direct;
        }

        let grant=direct.result;
        if(!isConvoNodePermissionGranted(grant,type,matchAny)){
            const res=resolver??this.createIdentityChainResolver(from,chain);
            if(!res.isDisabled){
                const chained=await res.getChainedPermissionAsync(to);
                if(!chained.success){
                    return chained;
                }
                grant|=chained.result;
            }
        }

        return isConvoNodePermissionGranted(grant,type,matchAny)?{success:true}:denied;
    }

    /**
     * Checks that `permissionFrom` can modify an edge between `from` and `to`. Write permission is
     * required to `from` and read or write permission is required to `to`. If `grant` is defined
     * `permissionFrom` must already hold every granted bit on `to`, preventing callers from granting
     * permissions they do not have.
     *
     * If `chainGrant` is defined the edge is a chain identity link with the given grant. Chain links
     * allow `from` to assume the identity of `to`, so `permissionFrom` must either be `to` or already
     * hold the identity of `to` through a chain with a mask containing every bit of `chainGrant`.
     */
    protected async checkEdgePermissionAsync(
        permissionFrom:string,
        from:string,
        to:string,
        grant:ConvoNodePermissionType|null|undefined,
        chainGrant:ConvoNodePermissionType|null|undefined,
        chain:ConvoIdentityChainOptions|undefined,
    ):PromiseResultTypeVoid{
        const denied:ResultTypeError={
            success:false,
            error:'Permission denied',
            statusCode:401,
        };
        const [fromPermission,toPermission]=await Promise.all([
            this.getNodePermissionAsync(permissionFrom,from,chain),
            this.getNodePermissionAsync(permissionFrom,to,chain),
        ]);
        if(!fromPermission.success){
            return fromPermission;
        }
        if(!toPermission.success){
            return toPermission;
        }
        const toGrant=toPermission.result;
        if(
            (fromPermission.result&ConvoNodePermissionType.write)!==ConvoNodePermissionType.write ||
            !(toGrant&ConvoNodePermissionType.readWrite) ||
            (grant && (toGrant&grant)!==grant)
        ){
            return denied;
        }

        if(chainGrant && permissionFrom!==to){
            const mask=await this.createIdentityChainResolver(permissionFrom,chain).getIdentityMaskAsync(to);
            if(!mask.success){
                return mask;
            }
            if((mask.result&chainGrant)!==chainGrant){
                return denied;
            }
        }

        return {success:true}
    }

    public async insertNodeAsync(node:ConvoNode,options?:InsertConvoNodeOptions):PromiseResultType<ConvoNode>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(node.path!==normalizeConvoNodePath(node.path,'none')){
            return {
                success:false,
                error:`Invalid node path. Paths should be normalized - ${node.path}`,
                statusCode:400,
            };
        }
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            };
        }
        if(options?.permissionFrom){
            const permission=await this.checkNodePermissionAsync(options.permissionFrom,node.path,ConvoNodePermissionType.write,false,options);
            if(!permission.success){
                return permission;
            }
        }
        const r=await this._driver.insertNodeAsync(node,options);
        if(r.success){
            this.triggerWatchEvent('node-insert',node.path);
        }
        return r;
    }


    public async updateNodeAsync(node:ConvoNodeUpdate,options?:UpdateConvoNodeOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(node.path!==normalizeConvoNodePath(node.path,'none')){
            return {
                success:false,
                error:`Invalid node path. Paths should be normalized - ${node.path}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom){
            const permission=await this.checkNodePermissionAsync(options.permissionFrom,node.path,ConvoNodePermissionType.write,false,options);
            if(!permission.success){
                return permission;
            }
        }

        if(node.data===null){
            node={...node,data:{}};
        }

        if(options?.mergeData && node.data){
            const current=await this.selectNodeByPathAsync(node.path,['data']);
            if(!current.success){
                return current;
            }
            if(current.result?.data){
                node={...node,data:{...current.result.data,...node.data}};
            }
        }

        const r=await this._driver.updateNodeAsync(node,options);

        if(r.success){
            this.triggerWatchEvent('node-update',node.path);
        }

        return r;
    }


    public async deleteNodeAsync(path:string,options?:DeleteConvoNodeOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(path!==normalizeConvoNodePath(path,'none')){
            return {
                success:false,
                error:`Invalid node path. Paths should be normalized - ${path}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom){
            const permission=await this.checkNodePermissionAsync(options.permissionFrom,path,ConvoNodePermissionType.write,false,options);
            if(!permission.success){
                return permission;
            }
        }
        const r=await this._driver.deleteNodeAsync(path,options);
        
        if(r.success){
            this.triggerWatchEvent('node-delete',path);
        }

        return r;
    }




    

    public async getEdgeByIdAsync(id:string,permissionFrom?:string):PromiseResultType<ConvoNodeEdge>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(permissionFrom!==undefined && permissionFrom!==normalizeConvoNodePath(permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${permissionFrom}`,
                statusCode:400,
            }
        }
        const r=await this._driver.queryEdgesAsync({id,permissionFrom,limit:1});
        if(!r.success){
            return r;
        }
        const edge=r.result.edges[0];
        if(edge){
            return {
                success:true,
                result:edge,
            };
        }else{
            return {
                success:false,
                error:'not found',
                statusCode:404,
            }
        }
    }

    public async insertEdgeAsync(edge:Omit<ConvoNodeEdge,"id">,options?:InsertConvoNodeEdgeOptions):PromiseResultType<ConvoNodeEdge>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(edge.from!==normalizeConvoNodePath(edge.from,'none')){
            return {
                success:false,
                error:`Invalid node path. Edge from paths should be normalized - ${edge.from}`,
                statusCode:400,
            }
        }
        if(edge.to!==normalizeConvoNodePath(edge.to,'none')){
            return {
                success:false,
                error:`Invalid node path. Edge to paths should be normalized - ${edge.to}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom){
            const permission=await this.checkEdgePermissionAsync(
                options.permissionFrom,
                edge.from,
                edge.to,
                edge.grant,
                edge.chainIdentity?edge.grant:undefined,
                options,
            );
            if(!permission.success){
                return permission;
            }
        }
        return this._driver.insertEdgeAsync(edge,options);
    }

    public async updateEdgeAsync(update:ConvoNodeEdgeUpdate,options?:UpdateConvoNodeEdgeOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }

        const edgeResult=await this.getEdgeByIdAsync(update.id);
        if(!edgeResult.success){
            return edgeResult;
        }
        const current=edgeResult.result;
        if(options?.permissionFrom){
            const willChain=update.chainIdentity===undefined?current.chainIdentity===true:update.chainIdentity===true;
            const chainChanged=willChain && (update.chainIdentity===true || update.grant!==undefined);
            const chainGrant=update.grant===undefined?current.grant:update.grant;
            const permission=await this.checkEdgePermissionAsync(
                options.permissionFrom,
                current.from,
                current.to,
                update.grant,
                chainChanged?chainGrant:undefined,
                options,
            );
            if(!permission.success){
                return permission;
            }
        }
        return await this._driver.updateEdgeAsync(update,options);
    }

    public async deleteEdgeAsync(id:string,options?:DeleteConvoNodeEdgeOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }

        const edgeResult=await this.getEdgeByIdAsync(id);
        if(!edgeResult.success){
            return edgeResult;
        }
        const current=edgeResult.result;
        if(options?.permissionFrom){
            const permission=await this.checkEdgePermissionAsync(options.permissionFrom,current.from,current.to,undefined,undefined,options);
            if(!permission.success){
                return permission;
            }
        }
        return await this._driver.deleteEdgeAsync(id,options);
    }

    

    public async getEmbeddingByIdAsync(id:string,permissionFrom?:string):PromiseResultType<ConvoNodeEmbedding>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(permissionFrom!==undefined && permissionFrom!==normalizeConvoNodePath(permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${permissionFrom}`,
                statusCode:400,
            }
        }
        const r=await this._driver.queryEmbeddingsAsync({id,permissionFrom,limit:1});
        if(!r.success){
            return r;
        }
        const embedding=r.result.embeddings[0];
        if(embedding){
            return {
                success:true,
                result:embedding,
            };
        }else{
            return {
                success:false,
                error:'not found',
                statusCode:404,
            }
        }
    }

    public async insertEmbeddingAsync(embedding:Omit<ConvoNodeEmbedding,"id">,options?:InsertConvoNodeEmbeddingOptions):PromiseResultType<ConvoNodeEmbedding>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(embedding.path!==normalizeConvoNodePath(embedding.path,'none')){
            return {
                success:false,
                error:`Invalid node path. Embedding paths should be normalized - ${embedding.path}`,
                statusCode:400,
            }
        }
        if(embedding.instructions && !this.enableConvoExecution){
            return {
                success:false,
                error:'Embedding instructions require Convo-Lang execution to be enabled',
                statusCode:400,
            }
        }
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }
        if(options?.permissionFrom){
            const permission=await this.checkNodePermissionAsync(options.permissionFrom,embedding.path,ConvoNodePermissionType.write,false,options);
            if(!permission.success){
                return permission;
            }
        }
        return await this._driver.insertEmbeddingAsync(embedding,options);
    }

    public async updateEmbeddingAsync(update:ConvoNodeEmbeddingUpdate,options?:UpdateConvoNodeEmbeddingOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(update.instructions && !this.enableConvoExecution){
            return {
                success:false,
                error:'Embedding instructions require Convo-Lang execution to be enabled',
                statusCode:400,
            }
        }
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }

        const embeddingResult=await this.getEmbeddingByIdAsync(update.id);
        if(!embeddingResult.success){
            return embeddingResult;
        }
        const current=embeddingResult.result;
        if(options?.permissionFrom){
            const permission=await this.checkNodePermissionAsync(options.permissionFrom,current.path,ConvoNodePermissionType.write,false,options);
            if(!permission.success){
                return permission;
            }
        }
        return await this._driver.updateEmbeddingAsync(update,options);
    }

    public async deleteEmbeddingAsync(id:string,options?:DeleteConvoNodeEmbeddingOptions):PromiseResultTypeVoid
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        if(options?.permissionFrom!==undefined && options.permissionFrom!==normalizeConvoNodePath(options.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${options.permissionFrom}`,
                statusCode:400,
            }
        }

        const embeddingResult=await this.getEmbeddingByIdAsync(id);
        if(!embeddingResult.success){
            return embeddingResult;
        }
        const current=embeddingResult.result;
        if(options?.permissionFrom){
            const permission=await this.checkNodePermissionAsync(options.permissionFrom,current.path,ConvoNodePermissionType.write,false,options);
            if(!permission.success){
                return permission;
            }
        }
        return await this._driver.deleteEmbeddingAsync(id,options);
    }

    protected async selectNodeByPathAsync(path:string,keys:(keyof ConvoNode)[]|'*'):PromiseResultType<Partial<ConvoNode>|undefined>
    {
        const r=await this._driver.selectNodesByPathsAsync(keys,[path],[{prop:'path'}]);
        if(!r.success){
            return r;
        }
        return {
            success:true,
            result:r.result[0]
        }
    }

    /**
     * Generates a vector for the given embedding.
     * Steps:
     * - Get node with matching path
     * - Extract value pointed to by the `prop` property of the embedding
     * - If the embedding includes instructions and Convo-Lang execution is enabled the instructions
     *   are evaluated as raw convo-lang and the result is used as the text value to generate embeddings for.
     * - Generate embeddings using the configured ConvoEmbeddingsService or use the MockConvoEmbeddingsService
     *   if one is not configured.
     */
    public async generateEmbeddingVectorAsync(embedding:ConvoNodeEmbedding):PromiseResultType<any>
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        if(embedding.instructions && !this.enableConvoExecution){
            return {
                success:false,
                error:'Embedding instructions require Convo-Lang execution to be enabled',
                statusCode:400,
            }
        }
        
        const nodeResult=await this.selectNodeByPathAsync(embedding.path,'*');
        if(!nodeResult.success){
            return nodeResult;
        }
        const node=nodeResult.result;
        if(!node){
            return {
                success:false,
                error:'Target node not found',
                statusCode:404,
            }
        }

        let value:any=getValueByPath(node,embedding.prop);
        if(embedding.instructions){
            const conversation=this.createConversation();
            conversation.defaultVars['node']=node;
            conversation.defaultVars['embedding']=embedding;
            conversation.defaultVars['value']=value;
            try{
                conversation.append(embedding.instructions);
            }catch(ex){
                return {
                    success:false,
                    error:`Invalid embedding.instructions - ${getErrorMessage(ex)}`,
                    statusCode:400
                }
            }
            try{
                const r=await conversation.completeAsync();
                value=r.message?.content?.trim()||value;
            }catch(ex){
                return {
                    success:false,
                    error:`Embeddings natural language content generation failed - ${getErrorMessage(ex)}`,
                    statusCode:500
                }
            }
        }

        const embeddingResult=await this.generateEmbeddingsAsync({
            ...this.embeddingOptions,
            text:String(value),
        });

        if(!embeddingResult.success){
            return embeddingResult;
        }

        return {
            success:true,
            result:embeddingResult.result.embedding
        }

    }

    public async queryEdgesAsync(query:ConvoNodeEdgeQuery):PromiseResultType<ConvoNodeEdgeQueryResult>{
        const init=await this.initAsync();
        if(!init.success){return init}

        if(query.permissionFrom!==undefined && query.permissionFrom!==normalizeConvoNodePath(query.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${query.permissionFrom}`,
                statusCode:400,
            }
        }
        
        return await this._driver.queryEdgesAsync({...query,limit:clampQueryLimit(query.limit),nextToken:undefined});
    }

    public async queryEmbeddingsAsync(query:ConvoNodeEmbeddingQuery):PromiseResultType<ConvoNodeEmbeddingQueryResult>
    {
        const init=await this.initAsync();
        if(!init.success){return init}

        if(query.permissionFrom!==undefined && query.permissionFrom!==normalizeConvoNodePath(query.permissionFrom,'none')){
            return {
                success:false,
                error:`Invalid node path. Permission paths should be normalized - ${query.permissionFrom}`,
                statusCode:400,
            }
        }
        
        return await this._driver.queryEmbeddingsAsync({...query,limit:clampQueryLimit(query.limit),nextToken:undefined});
    }

    protected async generateEmbeddingsAsync(request:ConvoEmbeddingsGenerationRequest):PromiseResultType<ConvoEmbeddingsGenerationResult>
    {
        const service=this.embeddingsService??getDefaultMockConvoEmbeddingsService();
        return await service.generateEmbeddingsAsync(request);
    }

    /**
     * Creates a Convo-Lang conversation that can be used for natural language processing.
     */
    protected createConversation()
    {
        return new Conversation(this.convoOptions);
    }

 
    public async executeCommandAsync<TKeys extends ConvoNodeKeySelection='*'>(
        command:ConvoDbCommand<TKeys>
    ):PromiseResultType<ConvoDbCommandResult<TKeys>>
    {
        const init=await this.initAsync();
        if(!init.success){return init}
        
        const actionNames=Object.keys(command);
        const action=actionNames[0] as keyof ConvoDbCommand<TKeys>;
        if(actionNames.length!==1 || !action){
            return {
                success:false,
                error:'Exactly one action should be defined for a ConvoDbCommand',
                statusCode:400,
            };
        }

        let result:ResultType<any>;

        switch(action){

            case 'driverCmd':
                result=(await callConvoDbDriverCmdAsync(
                    this._driver,
                    command.driverCmd!.fn,
                    command.driverCmd!.args
                )) as ResultType<any>;
                break;

            case 'queryNodes':
                result=await this.queryNodesAsync(command.queryNodes!.query);
                break;

            case 'getNodesByPath':
                result=await this.getNodesByPathAsync(
                    command.getNodesByPath!.path,
                    command.getNodesByPath!.permissionFrom,
                    command.getNodesByPath,
                );
                break;

            case 'getNodePermission':
                result=await this.getNodePermissionAsync(
                    command.getNodePermission!.fromPath,
                    command.getNodePermission!.toPath,
                    command.getNodePermission,
                );
                break;

            case 'checkNodePermission':{
                const r=await this.checkNodePermissionAsync(
                    command.checkNodePermission!.fromPath,
                    command.checkNodePermission!.toPath,
                    command.checkNodePermission!.type,
                    command.checkNodePermission!.matchAny,
                    command.checkNodePermission,
                );
                if(r.success){
                    result={success:true,result:true};
                }else if(r.statusCode===401){
                    result={success:true,result:false};
                }else{
                    result=r;
                }
                break;
            }

            case 'insertNode':
                result=await this.insertNodeAsync(
                    command.insertNode!.node,
                    command.insertNode!.options,
                );
                break;

            case 'updateNode':{
                const r=await this.updateNodeAsync(
                    command.updateNode!.node,
                    command.updateNode!.options,
                );
                result=r.success?{success:true,result:true}:r;
                break;
            }

            case 'deleteNode':{
                const r=await this.deleteNodeAsync(
                    command.deleteNode!.path,
                    command.deleteNode!.options,
                );
                result=r.success?{success:true,result:true}:r;
                break;
            }

            case 'queryEdges':
                result=await this.queryEdgesAsync(command.queryEdges!.query);
                break;

            case 'getEdgeById':
                result=await this.getEdgeByIdAsync(
                    command.getEdgeById!.id,
                    command.getEdgeById!.permissionFrom,
                );
                break;

            case 'insertEdge':
                result=await this.insertEdgeAsync(
                    command.insertEdge!.edge,
                    command.insertEdge!.options,
                );
                break;

            case 'updateEdge':{
                const r=await this.updateEdgeAsync(
                    command.updateEdge!.update,
                    command.updateEdge!.options,
                );
                result=r.success?{success:true,result:true}:r;
                break;
            }

            case 'deleteEdge':{
                const r=await this.deleteEdgeAsync(
                    command.deleteEdge!.id,
                    command.deleteEdge!.options,
                );
                result=r.success?{success:true,result:true}:r;
                break;
            }

            case 'queryEmbeddings':
                result=await this.queryEmbeddingsAsync(command.queryEmbeddings!.query);
                break;

            case 'getEmbeddingById':
                result=await this.getEmbeddingByIdAsync(
                    command.getEmbeddingById!.id,
                    command.getEmbeddingById!.permissionFrom,
                );
                break;

            case 'insertEmbedding':
                result=await this.insertEmbeddingAsync(
                    command.insertEmbedding!.embedding,
                    command.insertEmbedding!.options,
                );
                break;

            case 'updateEmbedding':{
                const r=await this.updateEmbeddingAsync(
                    command.updateEmbedding!.update,
                    command.updateEmbedding!.options,
                );
                result=r.success?{success:true,result:true}:r;
                break;
            }

            case 'deleteEmbedding':{
                const r=await this.deleteEmbeddingAsync(
                    command.deleteEmbedding!.id,
                    command.deleteEmbedding!.options,
                );
                result=r.success?{success:true,result:true}:r;
                break;
            }

            case 'hasBlob':
                result=await this.hasBlobAsync(command.hasBlob!.path,command.hasBlob!.permissionFrom,command.hasBlob);
                break;

            case 'openBlob':
                result=await this.openBlobAsync(command.openBlob!.path,command.openBlob!.permissionFrom,command.openBlob);
                break;

            case 'writeBlob':{
                const r=await this.writeBlobAsync(command.writeBlob!.path,command.writeBlob!.blob,command.writeBlob!.permissionFrom,command.writeBlob);
                result=r.success?{success:true,result:true}:r;
                break;
            }

            default:
                return {
                    success:false,
                    error:`Unknown command action - ${action as string}`,
                    statusCode:400,
                };
        }

        return (result.success?
            {
                success:true,
                result:{[action]:result.result},
            }
        :
            result
        );
    }

    public async executeCommandsAsync(commands:ConvoDbCommand<any>[]):PromiseResultType<ConvoDbCommandResult<any>[]>
    {
        const results:ConvoDbCommandResult<any>[]=[];
        for(let i=0;i<commands.length;i++){
            const cmd=commands[i];
            if(!cmd){
                continue;
            }
            const r=await this.executeCommandAsync(cmd);
            if(!r.success){
                return {
                    metadata:{successfulResults:results},
                    success:false,
                    error:`Command error at index: ${i}, error: ${r.error}`,
                    statusCode:r.statusCode,
                }
            }
            results.push(r.result);
        }

        return {success:true,result:results};
    }
}

/**
 * Returns the next traversal stage in the fixed query evaluation order.
 *
 * The stage order is defined by `allConvoStepStages`. If `stage` is the final stage,
 * `undefined` is returned.
 *
 * @param stage Current traversal stage.
 */
const getNextStepStage=(stage:ConvoStepStage):ConvoStepStage|undefined=>{
    const i=allConvoStepStages.indexOf(stage);
    return (allConvoStepStages as any)[i+1];
}

/**
 * Converts a node key selection into a concrete key list or `"*"`.
 *
 * Selection rules:
 * - `null`, `undefined`, or `"*"` become `"*"`
 * - arrays containing `"*"`, `null`, or `undefined` become `"*"`
 * - otherwise the selected keys are returned as an array
 *
 * @param sourceKeys Requested node key selection.
 */
const convoNodeKeySelectionToKeys=(sourceKeys:ConvoNodeKeySelection):(keyof ConvoNode)[]|'*'=>{

    if(!Array.isArray(sourceKeys)){
        return sourceKeys==='*' || sourceKeys===null || sourceKeys===undefined?'*':[sourceKeys];
    }
    const keys:(keyof ConvoNode)[]=[];
    for(const k of sourceKeys){
        if(k==='*' || k===null || k===undefined){
            return '*';
        }
        keys.push(k);
    }

    return keys;
}

/**
 * Returns a new initial traversal state
 */
const createInitialTraversalState=():QueryTraversalState=>({
    step:0,
    initState:true,
    stepStage:allConvoStepStages[0],
    returnedCount:0,
    scanCount:0,
    paths:[],
});

/**
 * Returns a hash of the query used to bind next tokens to the query they were created for.
 * `nextToken` and `limit` are excluded so callers can change page size between pages.
 */
const getQueryHash=(query:ConvoNodeQuery<any>):string=>{
    const {nextToken,limit,...rest}=query;
    return strHashBase64(JSON.stringify(rest));
}

/**
 * Clamps edge and embedding query limits to the max allowed query limit
 */
const clampQueryLimit=(limit:number|undefined):number=>{
    return Math.max(0,Math.min(limit??defaultConvoNodeEdgeQueryLimit,maxConvoNodeQueryLimit));
}

const bytesToBase64Url=(bytes:Uint8Array):string=>{
    let binary='';
    const chunkSize=0x8000;
    for(let i=0;i<bytes.length;i+=chunkSize){
        binary+=String.fromCharCode(...bytes.subarray(i,i+chunkSize));
    }
    return globalThis.btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

const base64UrlToBytes=(value:string):Uint8Array<ArrayBuffer>=>{
    const b64=value.replace(/-/g,'+').replace(/_/g,'/');
    const binary=globalThis.atob(b64+'='.repeat((4-b64.length%4)%4));
    const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++){
        bytes[i]=binary.charCodeAt(i);
    }
    return bytes;
}

/**
 * Normalizes the provided paths array in place.
 *
 * @param paths Paths to normalize.
 * @returns The first invalid original path if one is found; otherwise `undefined`.
 */
const normalizationPaths=(paths:string[]):string|undefined=>{
    for(let i=0;i<paths.length;i++){
        const n=normalizeConvoNodePath(paths[i],'none');
        if(!n){
            return paths[i]??'(empty)';
        }
        paths[i]=n;
    }
    return undefined;
}

/**
 * Converts a failed result into a `ConvoNodeStreamItem` error and optionally persists the
 * error information onto the traversal state so pagination can resume with the same failure.
 *
 * If a success result is mistakenly passed in, a generic internal error item is returned.
 *
 * @param result Result to convert.
 * @param state Optional traversal state to update with error details.
 */
const errorResultToConvoNodeStreamItem=<T extends keyof ConvoNode>(result:ResultType<any>,state:QueryTraversalState|undefined):ConvoNodeStreamItem<T>=>{
    const r=(result.success?
        {
            type:'error',
            error:'Success passed as error',
            statusCode:500,
        } as const
    :
        {
            type:'error',
            error:result.error,
            statusCode:result.statusCode,
        } as const
    );

    if(state){
        state.error=r.error;
        state.errorCode=r.statusCode;
    }

    return r;
}

interface WatcherUpdate
{
    type:ConvoNodeStreamItemType;
    error?:ResultTypeError;
    path?:string;
}

interface Watcher
{
    condition:ConvoNodeWatchCondition;
    pathMatcher?:(path:string)=>boolean;
    next?:(items:WatcherUpdate[]|'ping')=>void;
    /**
     * Stores stream items until next can be called.
     */
    queue?:WatcherUpdate[];
    dispose:DisposeCallback;

    itemMap:Record<string,Partial<ConvoNodeStreamItem<any>>>;

    loopCount:number;
    lastSend:number;
}
