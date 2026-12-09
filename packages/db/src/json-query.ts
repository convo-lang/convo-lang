import { ConvoNodeCondition, ConvoNodeEdge, ConvoNodeEdgeQuery, ConvoNodeEmbedding, ConvoNodeEmbeddingQuery, ConvoNodeOrderBy, ConvoNodePermissionType, ConvoNodeQueryStep, isConvoNodeGroupCondition, isConvoNodePropertyCondition, normalizeConvoNodePath } from "@convo-lang/convo-lang";

export interface JsonQuerySortOptions<T>
{
    pathOrder?:string[];
    getPath?:(value:T)=>string;
    nullsLast?:boolean;
}

/**
 * Selects keys from a JSON object.
 */
export const selectJsonQueryKeys=<T extends Record<string,any>>(source:T,keys:(keyof T)[]|'*',cloneValue?:(value:any)=>any):Partial<T>=>{
    if(keys==='*'){
        return cloneValue?cloneValue(source):source;
    }

    const obj:Partial<T>={};
    for(const key of keys){
        obj[key]=cloneValue?cloneValue(source[key]):source[key];
    }
    return obj;
}

/**
 * Gets a nested value from an object using dot notation.
 */
export const getJsonQueryValueByPath=(obj:any,path:string):any=>{
    if(!path){
        return undefined;
    }

    const parts=path.split('.');
    let current=obj;

    for(const part of parts){
        if(current===undefined || current===null){
            return undefined;
        }
        current=current[part];
    }

    return current;
}

/**
 * Evaluates a ConvoNodeCondition against any JSON object.
 */
export const evaluateJsonQueryCondition=(target:any,condition:ConvoNodeCondition):boolean=>{
    if(isConvoNodePropertyCondition(condition)){
        const left=getJsonQueryValueByPath(target,condition.target);
        const right=condition.value;

        switch(condition.op){
            case '=':
                return areJsonQueryValuesEqual(left,right);
            case '!=':
                return !areJsonQueryValuesEqual(left,right);
            case '>':
                return left>right;
            case '<':
                return left<right;
            case '>=':
                return left>=right;
            case '<=':
                return left<=right;
            case 'in':
                return Array.isArray(right)?right.some(v=>areJsonQueryValuesEqual(v,left)):false;
            case 'all-in':
                return Array.isArray(left) && Array.isArray(right)?left.every(v=>right.some(rv=>areJsonQueryValuesEqual(rv,v))):false;
            case 'any-in':
                return Array.isArray(left) && Array.isArray(right)?left.some(v=>right.some(rv=>areJsonQueryValuesEqual(rv,v))):false;
            case 'contains':
                return Array.isArray(left)?left.some(v=>areJsonQueryValuesEqual(v,right)):false;
            case 'contains-all':
                return Array.isArray(left) && Array.isArray(right)?right.every(v=>left.some(lv=>areJsonQueryValuesEqual(lv,v))):false;
            case 'contains-any':
                return Array.isArray(left) && Array.isArray(right)?right.some(v=>left.some(lv=>areJsonQueryValuesEqual(lv,v))):false;
            case 'like':
                return jsonQueryWildcardMatch(String(left??''),String(right),false);
            case 'ilike':
                return jsonQueryWildcardMatch(String(left??''),String(right),true);
            default:
                return false;
        }
    }

    if(isConvoNodeGroupCondition(condition)){
        if(!condition.conditions.length){
            return false;
        }
        switch(condition.groupOp){
            case 'and':
                return condition.conditions.every(c=>evaluateJsonQueryCondition(target,c));
            case 'or':
                return condition.conditions.some(c=>evaluateJsonQueryCondition(target,c));
            default:
                return false;
        }
    }

    return false;
}

/**
 * Compares JSON primitive values. Non-strict equality falls back to string comparison.
 */
export const areJsonQueryValuesEqual=(a:any,b:any):boolean=>{
    if(a===b){
        return true;
    }
    if(a===undefined || a===null || b===undefined || b===null){
        return false;
    }
    return String(a)===String(b);
}

/**
 * Matches a string against a `*` wildcard pattern.
 */
export const jsonQueryWildcardMatch=(value:string,pattern:string,ignoreCase=false):boolean=>{
    const escaped=pattern.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*');
    return new RegExp(`^${escaped}$`,ignoreCase?'i':undefined).test(value);
}

/**
 * Matches a node path against a query step path.
 */
export const doesJsonQueryPathMatchStepPath=(nodePath:string,stepPath:string):boolean=>{
    return createJsonQueryPathMatcher(stepPath)(nodePath);
}

/**
 * Creates a matcher for ConvoDb query step paths.
 */
export const createJsonQueryPathMatcher=(stepPath:string):(nodePath:string)=>boolean=>{
    const normalizedStepPath=normalizeJsonQueryStepPath(stepPath);
    if(normalizedStepPath===null){
        return ()=>false;
    }

    if(!hasJsonQueryPathWildcard(normalizedStepPath)){
        return nodePath=>normalizeConvoNodePath(nodePath,'none')===normalizedStepPath;
    }

    const stepSegments=getJsonQueryPathSegments(normalizedStepPath);

    return nodePath=>{
        const normalizedNodePath=normalizeConvoNodePath(nodePath,'none');
        if(normalizedNodePath===undefined){
            return false;
        }

        return doJsonQueryPathSegmentsMatch(getJsonQueryPathSegments(normalizedNodePath),stepSegments,0,0,new Map());
    }
}

/**
 * Normalizes a query step path.
 */
export const normalizeJsonQueryStepPath=(stepPath:string):string|null=>{
    return normalizeConvoNodePath(stepPath,'any')??null;
}

/**
 * Returns true if a query path contains a wildcard token.
 */
export const hasJsonQueryPathWildcard=(path:string):boolean=>{
    return path.includes('*');
}

/**
 * Returns the literal path prefix before the first wildcard segment.
 */
export const getJsonQueryPathLiteralPrefix=(path:string):string=>{
    const normalized=normalizeJsonQueryStepPath(path)??path;
    const firstWildcard=normalized.indexOf('*');
    if(firstWildcard<0){
        return ensureJsonQueryTrailingSlash(normalized);
    }

    const slash=normalized.lastIndexOf('/',firstWildcard);
    if(slash<0){
        return '/';
    }

    return normalized.substring(0,slash+1) || '/';
}

/**
 * Appends a SQL filter that narrows candidates for a query path glob.
 */
export const appendJsonQueryPathGlobCandidateFilter=(where:string[],bind:any[],glob:string,columnName:string):void=>{
    const firstWildcard=glob.indexOf('*');
    if(firstWildcard<0){
        where.push(`${columnName} = ?`);
        bind.push(glob);
        return;
    }

    const prefix=glob.substring(0,firstWildcard);
    if(!prefix || prefix==='/'){
        return;
    }

    if(prefix.endsWith('/')){
        const base=prefix.substring(0,prefix.length-1) || '/';
        if(base==='/'){
            return;
        }

        where.push(`(${columnName} = ? OR ${columnName} LIKE ? ESCAPE '\\')`);
        bind.push(base,`${escapeJsonQuerySqlLikeLiteral(prefix)}%`);
    }else{
        where.push(`${columnName} LIKE ? ESCAPE '\\'`);
        bind.push(`${escapeJsonQuerySqlLikeLiteral(prefix)}%`);
    }
}

const ensureJsonQueryTrailingSlash=(path:string):string=>{
    return path.endsWith('/')?path:`${path}/`;
}

const getJsonQueryPathSegments=(path:string):string[]=>{
    return path==='/'?[]:path.slice(1).split('/');
}

const doJsonQueryPathSegmentsMatch=(nodeSegments:string[],stepSegments:string[],nodeIndex:number,stepIndex:number,memo:Map<string,boolean>):boolean=>{
    const memoKey=`${nodeIndex}:${stepIndex}`;
    const memoValue=memo.get(memoKey);
    if(memoValue!==undefined){
        return memoValue;
    }

    let result:boolean;

    if(stepIndex>=stepSegments.length){
        result=nodeIndex>=nodeSegments.length;
    }else{
        const stepSegment=stepSegments[stepIndex];

        if(stepSegment==='**'){
            result=false;
            for(let i=nodeIndex;i<=nodeSegments.length;i++){
                if(doJsonQueryPathSegmentsMatch(nodeSegments,stepSegments,i,stepIndex+1,memo)){
                    result=true;
                    break;
                }
            }
        }else{
            result=(
                nodeIndex<nodeSegments.length &&
                doesJsonQueryPathSegmentMatch(nodeSegments[nodeIndex]??'',stepSegment??'') &&
                doJsonQueryPathSegmentsMatch(nodeSegments,stepSegments,nodeIndex+1,stepIndex+1,memo)
            );
        }
    }

    memo.set(memoKey,result);
    return result;
}

const doesJsonQueryPathSegmentMatch=(nodeSegment:string,stepSegment:string):boolean=>{
    if(stepSegment.includes('**')){
        return false;
    }
    const escaped=stepSegment.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'[^/]*');
    return new RegExp(`^${escaped}$`).test(nodeSegment);
}

const escapeJsonQuerySqlLikeLiteral=(value:string):string=>{
    return value.replace(/\\/g,'\\\\').replace(/%/g,'\\%').replace(/_/g,'\\_');
}

/**
 * Sorts JSON values by ConvoNodeOrderBy rules.
 */
export const sortJsonQueryValues=<T>(values:T[],orderBy:ConvoNodeOrderBy[],options?:JsonQuerySortOptions<T>):void=>{
    const pathIndex=options?.pathOrder && options.getPath?
        new Map(options.pathOrder.map((path,index)=>[path,index])):
        undefined;

    values.sort((a,b)=>{
        for(const order of orderBy){
            const av=getJsonQueryValueByPath(a,order.prop);
            const bv=getJsonQueryValueByPath(b,order.prop);
            const cmp=compareJsonQueryValues(av,bv,options?.nullsLast);
            if(cmp!==0){
                return order.direction==='desc'?-cmp:cmp;
            }
        }
        if(pathIndex && options?.getPath){
            return (pathIndex.get(options.getPath(a))??0)-(pathIndex.get(options.getPath(b))??0);
        }
        return 0;
    });
}

/**
 * Compares JSON primitive values.
 */
export const compareJsonQueryValues=(a:any,b:any,nullsLast=false):number=>{
    if(a===b){
        return 0;
    }
    if(a===undefined || a===null){
        return nullsLast?1:-1;
    }
    if(b===undefined || b===null){
        return nullsLast?-1:1;
    }
    if(a>b){
        return 1;
    }
    if(a<b){
        return -1;
    }
    return String(a).localeCompare(String(b));
}

/**
 * Returns the permission granted from a source path to a target path.
 */
export const getJsonQueryPermissionValue=(edges:Iterable<ConvoNodeEdge>,fromPath:string,toPath:string):ConvoNodePermissionType=>{
    let grant=ConvoNodePermissionType.none;

    for(const edge of edges){
        if(edge.from===fromPath && edge.grant && isJsonQuerySameOrAncestorPath(edge.to,toPath)){
            grant|=edge.grant;
        }
    }

    return grant;
}

/**
 * Checks if a permission grant exists.
 */
export const hasJsonQueryPermission=(edges:Iterable<ConvoNodeEdge>,fromPath:string,toPath:string,required:ConvoNodePermissionType):boolean=>{
    if(required===ConvoNodePermissionType.none){
        return true;
    }
    const grant=getJsonQueryPermissionValue(edges,fromPath,toPath);
    return (grant&required)===required;
}

/**
 * Returns true when `ancestor` is the same path as `nodePath` or an ancestor path.
 */
export const isJsonQuerySameOrAncestorPath=(ancestor:string,nodePath:string):boolean=>{
    return ancestor==='/' || nodePath===ancestor || nodePath.startsWith(`${ancestor}/`);
}

/**
 * Matches an edge against a query-step edge condition.
 */
export const doesJsonQueryEdgeMatchCondition=(edge:ConvoNodeEdge,condition:string|ConvoNodeCondition):boolean=>{
    return typeof condition==='string'?
        edge.type===condition:
        evaluateJsonQueryCondition(edge,condition);
}

/**
 * Selects destination node paths by traversing JSON edges.
 */
export const selectJsonQueryEdgeDestinationPaths=(edges:Iterable<ConvoNodeEdge>,step:Required<Pick<ConvoNodeQueryStep,'edge'|'edgeDirection'>>&Pick<ConvoNodeQueryStep,'edgeLimit'>,sourcePaths:string[]|null):string[]=>{
    const sourceSet=sourcePaths?new Set(sourcePaths):undefined;
    const selected:string[]=[];
    const selectedSet=new Set<string>();

    for(const edge of edges){
        if(!doesJsonQueryEdgeMatchCondition(edge,step.edge)){
            continue;
        }

        if((step.edgeDirection==='forward' || step.edgeDirection==='bi') && (!sourceSet || sourceSet.has(edge.from))){
            addJsonQuerySelectedPath(edge.to,selected,selectedSet);
        }

        if((step.edgeDirection==='reverse' || step.edgeDirection==='bi') && (!sourceSet || sourceSet.has(edge.to))){
            addJsonQuerySelectedPath(edge.from,selected,selectedSet);
        }

        if(step.edgeLimit!==undefined && selected.length>=step.edgeLimit){
            break;
        }
    }

    return step.edgeLimit===undefined?selected:selected.slice(0,Math.max(0,step.edgeLimit));
}

const addJsonQuerySelectedPath=(path:string,selected:string[],selectedSet:Set<string>):void=>{
    if(!selectedSet.has(path)){
        selectedSet.add(path);
        selected.push(path);
    }
}

/**
 * Matches an edge against a raw edge query.
 */
export const doesJsonQueryEdgeMatchQuery=(edge:ConvoNodeEdge,query:ConvoNodeEdgeQuery):boolean=>{
    return (
        (query.id===undefined || edge.id===query.id) &&
        (query.from===undefined || edge.from===query.from) &&
        (query.to===undefined || edge.to===query.to) &&
        (query.type===undefined || edge.type===query.type) &&
        (query.name===undefined || edge.name===query.name)
    );
}

/**
 * Matches an embedding against a raw embedding query.
 */
export const doesJsonQueryEmbeddingMatchQuery=(embedding:ConvoNodeEmbedding,query:ConvoNodeEmbeddingQuery):boolean=>{
    return (
        (query.id===undefined || embedding.id===query.id) &&
        (query.path===undefined || embedding.path===query.path) &&
        (query.type===undefined || embedding.type===query.type) &&
        (query.name===undefined || embedding.name===query.name) &&
        (query.prop===undefined || embedding.prop===query.prop)
    );
}

/**
 * Returns the root path, all ancestor paths and the path itself. Used to find grant edges that
 * apply to a path.
 */
export const getJsonQueryPathAncestors=(path:string):string[]=>{
    if(path==='/'){
        return ['/'];
    }
    const parts=path.split('/');
    const paths=['/'];
    let current='';
    for(let i=1;i<parts.length;i++){
        current+=`/${parts[i]}`;
        paths.push(current);
    }
    return paths;
}

/**
 * Selects edges with `chainIdentity` enabled, a defined non-`none` grant and a `from` path
 * contained in `fromPathsIn`.
 */
export const selectJsonQueryChainIdentityEdges=(
    edges:Iterable<ConvoNodeEdge>,
    keys:(keyof ConvoNodeEdge)[]|'*',
    fromPathsIn:string[],
    cloneValue?:(value:any)=>any
):Partial<ConvoNodeEdge>[]=>{
    const fromSet=new Set(fromPathsIn);
    const selected:Partial<ConvoNodeEdge>[]=[];
    for(const edge of edges){
        if(edge.chainIdentity===true && edge.grant && fromSet.has(edge.from)){
            selected.push(selectJsonQueryKeys(edge,keys,cloneValue));
        }
    }
    return selected;
}
