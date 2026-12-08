import { ConvoImport, ConvoImportService, ConvoImportTest, ConvoModule, ConvoScopeFunction, convoImportModifiers, convoToolLanguageHandler, findConvoToolLanguageHandler, getConvoToolCallArgs, getConvoToolConvo, getConvoToolFunctions } from "@convo-lang/convo-lang";
import { getUriProtocol } from "@iyio/common";
import { readFile } from "node:fs/promises";

/**
 * Priority of the tool import services. Higher than the default priority of file import services
 * so files imported using the `!tools` modifier are not claimed by them.
 */
export const convoToolImportServicePriority=100;

/**
 * Imports functions written in other languages using the `!tools` and `!extern` modifiers. The
 * language of a file is selected from the registered `ConvoToolLanguageHandler`s using the
 * extension of the file.
 *
 * The convo source of the import is defined by `@convo` comments in the file. When the `!extern`
 * modifier is used no convo is added and the import only provides the implementation of functions
 * declared in convo files.
 */
export class ConvoToolImportService implements ConvoImportService
{
    public readonly priority=convoToolImportServicePriority;

    public canImport(path:string,importTest:ConvoImportTest):boolean
    {
        const proto=getUriProtocol(path);
        return (
            (!proto || proto==='file') &&
            !path.includes('*') &&
            importTest.modifiers.includes(convoImportModifiers.tools) &&
            (findConvoToolLanguageHandler(path,convoToolLanguageHandler.all())?true:false)
        );
    }

    public async handleImport(_import:ConvoImport):Promise<ConvoModule>
    {
        const filePath=_import.targetPath;
        if(!filePath){
            throw new Error('Tool import has no target path');
        }

        const handler=findConvoToolLanguageHandler(filePath,convoToolLanguageHandler.all());
        if(!handler){
            throw new Error(`No tool language handler found for ${filePath}`);
        }

        const extern=_import.modifiers.includes(convoImportModifiers.extern);
        const content=await readFile(filePath,'utf8');

        const discovered=await handler.getFunctionsAsync?.({filePath,content,extern,import:_import})??[];
        const functions=getConvoToolFunctions(content,handler,extern,discovered);

        const externScopeFunctions:Record<string,ConvoScopeFunction>={};
        for(const fn of functions){
            externScopeFunctions[fn.name]=async (scope,ctx)=>{
                return await handler.callFunctionAsync({
                    filePath,
                    functionName:fn.name,
                    args:getConvoToolCallArgs(scope,ctx,fn.name,fn.params),
                    cancelToken:ctx.cancelToken,
                });
            };
        }

        return {
            name:_import.name,
            convo:getConvoToolConvo(functions,extern)||undefined,
            externScopeFunctions,
            sourceContent:content,
            filePath,
        };
    }
}
