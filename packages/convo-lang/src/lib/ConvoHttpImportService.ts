import { httpClient, isHttp } from "@iyio/common";
import { createConvoDataUrl, getConvoImportDataUrlContentType } from "./convo-data-url-lib.js";
import { ConvoImport, ConvoImportService, ConvoModule } from "./convo-types.js";

export class ConvoHttpImportService implements ConvoImportService
{
    public canImport(path:string):boolean
    {
        return isHttp(path);
    }

    public async handleImport(_import:ConvoImport):Promise<ConvoModule|ConvoModule[]|null>{
        const path=_import.targetPath??_import.name;
        const contentType=getConvoImportDataUrlContentType(path,_import.modifiers);
        if(contentType){
            const r=await httpClient().getAsync<Response>(path,{returnFetchResponse:true});
            if(!r?.ok){
                throw new Error(`Failed to load ${path} - status ${r?.status}`);
            }
            const data=new Uint8Array(await r.arrayBuffer());
            return {
                name:_import.name,
                content:createConvoDataUrl(contentType,data),
                isDataUrl:true,
                size:data.length,
                filePath:path,
            }
        }
        const isConvo=path?.toLowerCase().endsWith('.convo');
        const file=await httpClient().getStringAsync(path);
        return {
            name:_import.name,
            convo:isConvo?file:undefined,
            content:isConvo?undefined:file,
            filePath:path
        }
    }
}
