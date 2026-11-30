/**
 * Initializes Convo-Lang by registering completion providers and API keys with the root scope.
 * `initConvo` should be called once when an application starts, before any conversations are
 * completed. API keys and base URLs are read from environment variables by default.
 *
 * On the server the OpenAI, OpenRouter and Anthropic providers are registered by default. In the
 * browser the HTTP relay provider is registered by default so completions are sent to a
 * Convo-Lang API server and API keys are never exposed to the client.
 *
 * @example
 * import { initConvo } from '@convo-lang/convo-lang';
 *
 * initConvo();
 */

import { ScopeModule, deleteUndefined, initRootScope, rootScope } from '@iyio/common';
import { convoHttpRelayModule, httpConvoCompletionEndpointParam } from './HttpConvoCompletionService.js';
import { anthropicApiKeyParam, anthropicBaseUrlParam } from './providers/anthropic-params.js';
import { convoAnthropicModule } from './providers/anthropic-service.js';
import { openRouterApiKeyParam, openRouterBaseUrlParam } from './providers/open-router-params.js';
import { convoOpenRouterModule } from './providers/open-router-service.js';
import { openAiApiKeyParam, openAiBaseUrlParam } from './providers/openai-params.js';
import { convoOpenAiModule } from './providers/openai-service.js';

/**
 * Options used to initialize Convo-Lang
 */
export interface ConvoInitOptions
{
    /**
     * Prefix added to the names of environment variables read by `initConvo`.
     * @example "MY_APP_" reads MY_APP_OPENAI_API_KEY
     * @default ""
     */
    envPrefix?:string;

    /**
     * Environment variables API keys and base URLs are read from.
     * @default process.env
     */
    env?:Record<string,string|undefined>;

    /**
     * OpenAI API key.
     * @default env.OPENAI_API_KEY
     */
    openAiApiKey?:string;

    /**
     * Base URL of the OpenAI API or an OpenAI compatible API.
     * @default env.OPENAI_API_BASE_URL
     */
    openAiBaseUrl?:string;

    /**
     * OpenRouter API key.
     * @default env.OPEN_ROUTER_API_KEY
     */
    openRouterApiKey?:string;

    /**
     * Base URL of the OpenRouter API.
     * @default env.OPEN_ROUTER_BASE_URL
     */
    openRouterBaseUrl?:string;

    /**
     * Anthropic API key.
     * @default env.ANTHROPIC_API_KEY
     */
    anthropicApiKey?:string;

    /**
     * Base URL of the Anthropic API.
     * @default env.ANTHROPIC_BASE_URL
     */
    anthropicBaseUrl?:string;

    /**
     * URL of the Convo-Lang API used by the `http-relay` provider. Can be a path on the same
     * origin as the frontend, such as `/api/convo-lang`, or a full URL when the API is hosted on a
     * different domain, such as `https://api.example.com/api/convo-lang`.
     *
     * In the browser, pass the value directly. Bundlers such as Next.js only replace environment
     * variables written out in full, so `CONVO_API_BASE_URL` usually can't be read from `env`.
     * @default env.CONVO_API_BASE_URL or "/api/convo-lang"
     */
    convoApiBaseUrl?:string;

    /**
     * Built-in providers to register. When null no built-in providers are registered.
     * @default ['http-relay'] in the browser, ['open-ai','open-router','anthropic'] otherwise
     */
    defaultProviders?:ConvoBuiltInProvider[]|null;

    /**
     * Additional scope modules to register with the root scope, such as custom completion
     * services or import services.
     */
    additionalModules?:ScopeModule|ScopeModule[];

    /**
     * If true no warning is logged when Convo-Lang or the root scope has already been initialized.
     */
    noWarnAlreadyInited?:boolean;
}

/**
 * Completion providers built into Convo-Lang
 * - open-ai: OpenAI and OpenAI compatible APIs
 * - open-router: OpenRouter
 * - anthropic: Anthropic
 * - http-relay: Sends completions to a Convo-Lang API server using `HttpConvoCompletionService`
 */
export type ConvoBuiltInProvider='open-ai'|'open-router'|'anthropic'|'http-relay';

const _env:Record<string,string|undefined>=(globalThis as any).process?.env??{};

let inited=false;

/**
 * Initializes Convo-Lang by registering completion providers and API keys with the root scope.
 * Only the first call takes effect. If the root scope has already been initialized by other code
 * `initConvo` does nothing.
 */
export const initConvo=({
    env=_env,
    envPrefix='',
    openAiApiKey=env[envPrefix+'OPENAI_API_KEY'],
    openAiBaseUrl=env[envPrefix+'OPENAI_API_BASE_URL'],
    openRouterApiKey=env[envPrefix+'OPEN_ROUTER_API_KEY'],
    openRouterBaseUrl=env[envPrefix+'OPEN_ROUTER_BASE_URL'],
    anthropicApiKey=env[envPrefix+'ANTHROPIC_API_KEY'],
    anthropicBaseUrl=env[envPrefix+'ANTHROPIC_BASE_URL'],
    convoApiBaseUrl=env[envPrefix+'CONVO_API_BASE_URL']??'/api/convo-lang',
    defaultProviders=(globalThis as any).window?['http-relay']:['open-ai','open-router','anthropic'],
    noWarnAlreadyInited=false,
    additionalModules,
}:ConvoInitOptions={})=>{
    if(inited){
        if(!noWarnAlreadyInited){
            console.warn('Convo already inited');
        }
        return;
    }
    inited=true;
    if(rootScope.initCalled()){
        if(!noWarnAlreadyInited){
            console.warn('Convo root scope already inited');
        }
        return;
    }
    initRootScope(reg=>{

        reg.addParams(deleteUndefined({
            [openAiApiKeyParam.typeName]:openAiApiKey,
            [openAiBaseUrlParam.typeName]:openAiBaseUrl,
            [openRouterApiKeyParam.typeName]:openRouterApiKey,
            [openRouterBaseUrlParam.typeName]:openRouterBaseUrl,
            [anthropicApiKeyParam.typeName]:anthropicApiKey,
            [anthropicBaseUrlParam.typeName]:anthropicBaseUrl,
            [httpConvoCompletionEndpointParam.typeName]:convoApiBaseUrl,
        }) as Record<string,string>);

        if(defaultProviders){
            if(defaultProviders.includes('open-ai')){
                reg.use(convoOpenAiModule);
            }
            if(defaultProviders.includes('open-router')){
                reg.use(convoOpenRouterModule);
            }
            if(defaultProviders.includes('anthropic')){
                reg.use(convoAnthropicModule);
            }
            if(defaultProviders.includes('http-relay')){
                reg.use(convoHttpRelayModule);
            }
        }
        
        if(additionalModules){
            if(Array.isArray(additionalModules)){
                for(const m of additionalModules){
                    reg.use(m);
                }
            }else{
                reg.use(additionalModules);
            }
        }
    })
}
