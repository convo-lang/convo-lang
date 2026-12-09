import { ConvoDbDriver, ConvoIdentityChainOptions, ConvoIdentityCollection, ConvoNodeEdge, ConvoNodePermissionType, defaultConvoIdentityChainMaxDepth, PromiseResultType } from "@convo-lang/convo-lang";
import { getJsonQueryPathAncestors, getJsonQueryPermissionValue } from "./json-query.js";

/**
 * A connection that allows the `from` path to assume the identity of the `to` path
 */
export interface IdentityChainLink
{
    from:string;
    to:string;
    grant?:ConvoNodePermissionType;
}

/**
 * Maps chained identity paths to the permission mask of the chain
 */
export type IdentityChainMap=Map<string,ConvoNodePermissionType>;

/**
 * Builds chained identities starting at `identityPath`. The grant of the first link defines the
 * starting mask and the grants of following links are bitwise anded. Identities reachable by
 * multiple chains have their masks unioned. `identityPath` is never included in the returned map.
 */
export const buildIdentityChainsAsync=async (
    identityPath:string,
    maxDepth:number,
    getLinksAsync:(fromPaths:string[])=>PromiseResultType<IdentityChainLink[]>
):PromiseResultType<IdentityChainMap>=>{
    const masks:IdentityChainMap=new Map();
    let frontier:IdentityChainMap=new Map([[identityPath,ConvoNodePermissionType.all]]);

    for(let depth=0;depth<maxDepth && frontier.size;depth++){
        const r=await getLinksAsync([...frontier.keys()]);
        if(!r.success){
            return r;
        }
        const next:IdentityChainMap=new Map();
        for(const link of r.result){
            const fromMask=frontier.get(link.from);
            if(fromMask===undefined || link.to===identityPath){
                continue;
            }
            const mask=fromMask&(link.grant??ConvoNodePermissionType.none);
            if(!mask){
                continue;
            }
            const existing=masks.get(link.to)??ConvoNodePermissionType.none;
            const merged=existing|mask;
            if(merged===existing){
                continue;
            }
            masks.set(link.to,merged);
            next.set(link.to,(next.get(link.to)??ConvoNodePermissionType.none)|mask);
        }
        frontier=next;
    }

    return {
        success:true,
        result:masks,
    }
}

/**
 * Returns the chain links of an identity collection starting at `fromPaths`
 */
export const getIdentityCollectionLinks=(collection:ConvoIdentityCollection,fromPaths:string[]):IdentityChainLink[]=>{
    const fromSet=new Set(fromPaths);
    const chainNodes=new Set(collection.nodes.filter(n=>n.chainIdentity===true).map(n=>n.path));
    return collection.edges.filter(e=>
        e.chainIdentity===true &&
        e.grant &&
        fromSet.has(e.from) &&
        chainNodes.has(e.to)
    );
}

export interface IdentityChainResolverOptions extends ConvoIdentityChainOptions
{
    driver:ConvoDbDriver;
    identityPath:string;
    maxDepth?:number;
}

/**
 * Lazily builds and caches the chained identities of an identity path. Identity collection chains
 * are only evaluated against the identity collection and database chains are only evaluated against
 * the database.
 */
export class IdentityChainResolver
{
    public readonly identityPath:string;

    private readonly driver:ConvoDbDriver;
    private readonly collection?:ConvoIdentityCollection;
    private readonly disableDb:boolean;
    private readonly maxDepth:number;

    private collectionPromise?:PromiseResultType<IdentityChainMap>;
    private dbPromise?:PromiseResultType<IdentityChainMap>;

    public constructor({
        driver,
        identityPath,
        identityCollection,
        disableDbIdentityChaining=false,
        maxDepth=defaultConvoIdentityChainMaxDepth,
    }:IdentityChainResolverOptions){
        this.driver=driver;
        this.identityPath=identityPath;
        this.collection=identityCollection;
        this.disableDb=disableDbIdentityChaining;
        this.maxDepth=maxDepth;
    }

    /**
     * True if no chained identities can be built
     */
    public get isDisabled(){return !this.collection && this.disableDb}

    public getCollectionChainsAsync():PromiseResultType<IdentityChainMap>
    {
        const collection=this.collection;
        return this.collectionPromise??(this.collectionPromise=(collection?
            buildIdentityChainsAsync(this.identityPath,this.maxDepth,async paths=>({
                success:true,
                result:getIdentityCollectionLinks(collection,paths),
            }))
        :
            Promise.resolve({success:true,result:new Map()})
        ));
    }

    public getDbChainsAsync():PromiseResultType<IdentityChainMap>
    {
        return this.dbPromise??(this.dbPromise=(this.disableDb?
            Promise.resolve({success:true,result:new Map()})
        :
            buildIdentityChainsAsync(this.identityPath,this.maxDepth,paths=>this.selectDbLinksAsync(paths))
        ));
    }

    private async selectDbLinksAsync(fromPaths:string[]):PromiseResultType<IdentityChainLink[]>
    {
        const r=await this.driver.selectChainIdentityEdgesAsync(['from','to','grant'],fromPaths);
        if(!r.success){
            return r;
        }
        const edges=r.result.filter(e=>e.from && e.to && e.grant) as IdentityChainLink[];
        if(!edges.length){
            return {success:true,result:[]};
        }
        const nodes=await this.driver.selectNodesByPathsAsync(['path','chainIdentity'],[...new Set(edges.map(e=>e.to))],[]);
        if(!nodes.success){
            return nodes;
        }
        const chainNodes=new Set<string>();
        for(const n of nodes.result){
            if(n.path && n.chainIdentity===true){
                chainNodes.add(n.path);
            }
        }
        return {
            success:true,
            result:edges.filter(e=>chainNodes.has(e.to)),
        }
    }

    /**
     * Returns the permission granted to `toPath` by identity collection chains
     */
    public async getCollectionPermissionAsync(toPath:string):PromiseResultType<ConvoNodePermissionType>
    {
        const chains=await this.getCollectionChainsAsync();
        if(!chains.success){
            return chains;
        }
        let grant=ConvoNodePermissionType.none;
        if(this.collection){
            const edges=this.collection.edges as ConvoNodeEdge[];
            for(const [path,mask] of chains.result){
                grant|=mask&getJsonQueryPermissionValue(edges,path,toPath);
            }
        }
        return {success:true,result:grant};
    }

    /**
     * Returns the `to` paths of identity collection grant edges of chained identities
     */
    public async getCollectionGrantTargetsAsync():PromiseResultType<string[]>
    {
        const chains=await this.getCollectionChainsAsync();
        if(!chains.success){
            return chains;
        }
        const targets=new Set<string>();
        if(this.collection){
            for(const e of this.collection.edges){
                if(e.grant && chains.result.has(e.from)){
                    targets.add(e.to);
                }
            }
        }
        return {success:true,result:[...targets]};
    }

    /**
     * Returns the permission granted to `toPath` by all chained identities. Identity collection
     * chains are evaluated first and database chains are skipped if all permissions are granted.
     */
    public async getChainedPermissionAsync(toPath:string):PromiseResultType<ConvoNodePermissionType>
    {
        const col=await this.getCollectionPermissionAsync(toPath);
        if(!col.success){
            return col;
        }
        let grant=col.result;
        if(grant===ConvoNodePermissionType.all){
            return {success:true,result:grant};
        }

        const db=await this.getDbChainsAsync();
        if(!db.success){
            return db;
        }
        if(db.result.size){
            const edges=await this.driver.selectEdgesByPathsAsync(
                ['from','to','grant'],
                [...db.result.keys()],
                getJsonQueryPathAncestors(toPath),
                true
            );
            if(!edges.success){
                return edges;
            }
            for(const e of edges.result){
                grant|=(db.result.get(e.from??'')??ConvoNodePermissionType.none)&(e.grant??ConvoNodePermissionType.none);
            }
        }

        return {success:true,result:grant};
    }

    /**
     * Returns the unioned chain mask the identity path holds for the given chained identity path
     */
    public async getIdentityMaskAsync(path:string):PromiseResultType<ConvoNodePermissionType>
    {
        const col=await this.getCollectionChainsAsync();
        if(!col.success){
            return col;
        }
        const db=await this.getDbChainsAsync();
        if(!db.success){
            return db;
        }
        return {
            success:true,
            result:(col.result.get(path)??ConvoNodePermissionType.none)|(db.result.get(path)??ConvoNodePermissionType.none),
        }
    }
}
