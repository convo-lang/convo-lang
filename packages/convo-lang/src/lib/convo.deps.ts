import { defineProvider, defineService, defineStringParam } from "@iyio/common";
import type { ConvoCompletionService, ConvoConversationCache, ConvoConversationConverter, ConvoDataUrlImportHandler, ConvoEmbeddingsService, ConvoImportService, ConvoProjectConfig, ConvoStdImportOverride, ConvoToolLanguageHandler, ConvoTranscriptionService, ConvoTtsService, ConvoWebSearch } from "./convo-types.js";
import { ConvoLocalStorageCache } from "./ConvoLocalStorageCache.js";
import { ConvoVfsCache } from "./ConvoVfsCache.js";
import type { ConvoDb, ConvoDbConnectionStringHandler } from "./db/convo-db-types.js";
import { ConvoGitService } from "./git/convo-git-types.js";
import { PassthroughConvoConversationConverter } from "./PassthroughConvoConversationConverter.js";

export const convoCompletionService=defineService<ConvoCompletionService<any,any>>('ConvoCompletionService');

export const convoConversationConverterProvider=defineProvider<ConvoConversationConverter<any,any>>('convoConversationConverterProvider',()=>new PassthroughConvoConversationConverter());

export const convoCapabilitiesParams=defineStringParam('convoCapabilities');

export const convoDefaultModelParam=defineStringParam('convoDefaultModel');

export const convoCacheService=defineService<ConvoConversationCache>('convoCacheService',()=>globalThis.window?new ConvoLocalStorageCache():new ConvoVfsCache());

export const convoImportService=defineService<ConvoImportService>('convoImportService');

/**
 * Handlers that convert imported data url modules into convo. Built-in handlers, such as the image
 * handler, are always used after registered handlers.
 */
export const convoDataUrlImportHandler=defineService<ConvoDataUrlImportHandler>('ConvoDataUrlImportHandler');

export const convoProjectConfig=defineService<ConvoProjectConfig>('convoProjectConfig',()=>({}));

export const convoTranscriptionService=defineService<ConvoTranscriptionService>('ConvoTranscriptionService');
export const convoTtsService=defineService<ConvoTtsService>('ConvoTtsService');
export const convoEmbeddingsService=defineService<ConvoEmbeddingsService>('ConvoEmbeddingsService');
export const convoDbService=defineService<ConvoDb>('ConvoDb');
export const convoDbProvider=defineProvider<ConvoDbConnectionStringHandler>('ConvoDbProvider');
export const convoGitService=defineService<ConvoGitService>('ConvoGitService');
export const convoWebSearchService=defineService<ConvoWebSearch>('ConvoWebSearch');
/**
 * Providers that can override the convo source of `std://` imports. Providers are checked in
 * order and the first override found is used.
 */
export const convoStdImportOverrideService=defineService<ConvoStdImportOverride>('ConvoStdImportOverride');

/**
 * Handlers for importing functions written in other languages using the `!tools` modifier
 */
export const convoToolLanguageHandler=defineService<ConvoToolLanguageHandler>('ConvoToolLanguageHandler');
