import { ConvoHttpImportService, ConvoProjectConfig, FirecrawlConvoWebSearch, convoCapabilitiesParams, convoDbProvider, convoDefaultModelParam, convoGitService, convoImportService, convoOpenAiModule, convoOpenRouterModule, convoProjectConfig, convoStdImportOverrideService, convoToolLanguageHandler, convoWebSearchService, firecrawlApiKeyParam, openAiApiKeyParam, openAiAudioModelParam, openAiBaseUrlParam, openAiChatModelParam, openAiImageModelParam, openAiSecretsParam, openAiVisionModelParam } from '@convo-lang/convo-lang';
import { convoMcpClientModule } from "@convo-lang/convo-lang-mcp-client";
import type { ConvoDbLayerConfig } from '@convo-lang/db/LayeredConvoDb.js';
import { EnvParams, ScopeRegistration, deleteUndefined } from "@iyio/common";
import { nodeCommonModule } from "@iyio/node-common";
import { VfsCtrl, vfs } from '@iyio/vfs';
import { ConvoCliConfig, ConvoCliOptions } from "./convo-cli-types.js";
import { ConvoCliGitService } from './ConvoCliGitService.js';
import { ConvoFsImportService } from './ConvoFsImportService.js';
import { ConvoToolImportService } from './ConvoToolImportService.js';
import { ConvoBashToolHandler } from './tools/ConvoBashToolHandler.js';
import { ConvoGoToolHandler } from './tools/ConvoGoToolHandler.js';
import { ConvoJsToolHandler } from './tools/ConvoJsToolHandler.js';
import { ConvoPythonToolHandler } from './tools/ConvoPythonToolHandler.js';
import { ConvoRustToolHandler } from './tools/ConvoRustToolHandler.js';
import { ConvoTsToolHandler } from './tools/ConvoTsToolHandler.js';

export const convoCliModule=(
    scope:ScopeRegistration,
    vfsCtrl:VfsCtrl,
    config:ConvoCliConfig,
    options:ConvoCliOptions,
    projectConfig:ConvoProjectConfig|undefined
)=>{
    if(config.env && !config.overrideEnv){
        scope.addParams(config.env);
    }

    if(!options.config && !options.inlineConfig){
        scope.addParams(new EnvParams());
    }

    if(config.env && config.overrideEnv){
        scope.addParams(config.env);
    }

    scope.addParams(deleteUndefined({
        [openAiApiKeyParam.typeName]:config.apiKey,
        [openAiBaseUrlParam.typeName]:config.apiBaseUrl,
        [openAiChatModelParam.typeName]:config.chatModel,
        [openAiAudioModelParam.typeName]:config.audioModel,
        [openAiImageModelParam.typeName]:config.imageModel,
        [openAiVisionModelParam.typeName]:config.visionModel,
        [openAiSecretsParam.typeName]:config.secrets,

        [convoCapabilitiesParams.typeName]:config.capabilities,
        [convoDefaultModelParam.typeName]:config.defaultModel?.trim()||'gpt-4.1',
    }) as Record<string,string>);

    scope.use(nodeCommonModule);
    scope.use(convoOpenAiModule);
    //reg.use(convoBedrockModule);
    scope.use(convoMcpClientModule);
    scope.use(convoOpenRouterModule);
    //reg.use(convoAnthropicModule);
    scope.implementService(convoGitService,()=>new ConvoCliGitService());

    const firecrawlApiKey=config.env?.[firecrawlApiKeyParam.typeName]||globalThis.process?.env['FIRECRAWL_API_KEY'];
    if(firecrawlApiKey){
        scope.implementService(convoWebSearchService,()=>new FirecrawlConvoWebSearch({apiKey:firecrawlApiKey}));
    }

    convoCliDbModule(scope);
    

    scope.implementService(convoImportService,()=>new ConvoFsImportService());
    scope.implementService(convoImportService,()=>new ConvoHttpImportService());
    scope.implementService(convoImportService,()=>new ConvoToolImportService());
    convoCliToolsModule(scope);

    for(const override of options.stdImportOverrides??[]){
        scope.implementService(convoStdImportOverrideService,()=>override);
    }

    scope.implementService(vfs,()=>vfsCtrl);
    if(projectConfig){
        scope.implementService(convoProjectConfig,()=>projectConfig);
    }
}

export const convoCliDbModule=(
    scope:ScopeRegistration,
)=>{

    scope.implement(convoDbProvider,()=>{
        return async (type,args)=>{
            return (await import('@convo-lang/db')).inMemory(type,args)
        }
    },['mem']);

    scope.implement(convoDbProvider,()=>{
        return async (type,args)=>{
            const layered=await import('@convo-lang/db/LayeredConvoDb.js');

            const layers:((name:string)=>ConvoDbLayerConfig)[]=[];
            const layerConns=args.join(':').split('//');
            for(const layerConn of layerConns){
                const [mountPoint,type,...args]=layerConn.split(':');
                if(mountPoint && type){
                    const provider=scope.scope.to(convoDbProvider).get(type);
                    if(provider){
                        const factory=await provider(type,args);
                        if(factory){
                            layers.push((name:string)=>{
                                return {
                                    createDb:()=>factory(name),
                                    mountPoint,
                                }
                            });
                        }

                    }
                }
            }

            return (name:string)=>{
                return new layered.LayeredConvoDb({name,layers:layers.map(l=>l(name))});
            };
        }
    },['layered']);

    scope.implement(convoDbProvider,()=>{
        return async (type,args)=>{
            return (await import('@convo-lang/db-node')).sqlite(type,args)
        }
    },['sql','sqlite','node-sqlite']);

    if(globalThis.Bun){
        scope.implement(convoDbProvider,()=>{
            return async (type,args)=>{
                return (await import('@convo-lang/db-bun')).sqlite(type,args)
            }
        },['sql','sqlite','bun-sqlite']);

    }

    scope.implement(convoDbProvider,()=>{
        return async (type,args)=>{
            return (await import('@convo-lang/db-node')).sqlite(type,args)
        }
    },['fs','node-fs']);
}


/**
 * Registers the languages that can be imported using the `!tools` modifier
 */
export const convoCliToolsModule=(
    scope:ScopeRegistration,
)=>{
    scope.implementService(convoToolLanguageHandler,()=>new ConvoPythonToolHandler());
    scope.implementService(convoToolLanguageHandler,()=>new ConvoJsToolHandler());
    scope.implementService(convoToolLanguageHandler,()=>new ConvoTsToolHandler());
    scope.implementService(convoToolLanguageHandler,()=>new ConvoBashToolHandler());
    scope.implementService(convoToolLanguageHandler,()=>new ConvoGoToolHandler());
    scope.implementService(convoToolLanguageHandler,()=>new ConvoRustToolHandler());
}
