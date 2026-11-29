import { base64EncodeUrl, escapeRegex, getDirectoryName, getUriProtocol, joinPaths, normalizePath } from "@iyio/common";
import { VfsDirReadRecursiveOptions, vfs } from "@iyio/vfs";
import { getConvoDataUrlByteSize, getConvoImportDataUrlContentType } from "./convo-data-url-lib.js";
import { getConvoImportFilters, isConvoImportPathIncluded } from "./convo-lib.js";
import { ConvoImport, ConvoImportService, ConvoModule } from "./convo-types.js";

export class ConvoVfsImportService implements ConvoImportService
{
    public canImport(path:string):boolean
    {
        const proto=getUriProtocol(path);
        return !proto || proto==='file';
    }

    public async handleImport(_import:ConvoImport):Promise<ConvoModule|ConvoModule[]|null>{
        const path=_import.targetPath??_import.name;
        const baseDirRel=getDirectoryName(_import.name);
        const baseDir=normalizePath(joinPaths(_import.sourceDirectory??'.',baseDirRel));
        const filters=getConvoImportFilters(_import.modifiers);
        if(path.includes('*')){
            let rOptions:VfsDirReadRecursiveOptions|undefined;
            if(path.includes('**')){
                const [p,f]=path.split('**');
                if(f?.includes('*')){
                    rOptions={path:p||'/',filter:{match:f.split('*').map(v=>escapeRegex(v)).join('[^/]+'),stringMatchIsReg:true}};
                }else{
                    rOptions=f?{path:p||'/',filter:{endsWith:f}}:undefined;
                }
            }

            const items=await (rOptions?vfs().readDirRecursiveAsync(rOptions):vfs().readDirAsync(path));
            return await Promise.all(items.items.filter(i=>i.type==='file' && isConvoImportPathIncluded(i.path,filters)).map(i=>loadModuleAsync(
                i.path,
                i.path,
                joinPaths(baseDirRel,i.path.substring(baseDir.length+1)),
                _import.modifiers,
            )));
        }else{
            if(!isConvoImportPathIncluded(path,filters)){
                return null;
            }
            return await loadModuleAsync(
                path,
                _import.name,
                joinPaths(baseDirRel,path.substring(baseDir.length+1)),
                _import.modifiers,
            );
        }
    }
}

/**
 * Loads a module from the vfs. Binary files are loaded as data urls unless the `!raw` modifier is used.
 */
const loadModuleAsync=async (path:string,name:string,relativeName:string,modifiers:string[]):Promise<ConvoModule>=>{
    const contentType=getConvoImportDataUrlContentType(path,modifiers);
    if(contentType){
        const content=base64EncodeUrl(contentType,await vfs().readBufferAsync(path));
        return {
            name,
            content,
            isDataUrl:true,
            size:getConvoDataUrlByteSize(content),
            filePath:path,
            relativeName,
        }
    }
    const isConvo=name.toLowerCase().endsWith('.convo');
    const file=await vfs().readStringAsync(path);
    return {
        name,
        convo:isConvo?file:undefined,
        content:isConvo?undefined:file,
        filePath:path,
        relativeName,
    }
}
