import { UnsupportedError, asArray, deepClone, dupDeleteUndefined, escapeHtml, getFileName, getObjKeyCount, getValueByPath, isClassInstanceObject, parseBoolean, parseRegexCached, starStringTestCached, starStringToRegex, zodTypeToJsonScheme } from "@iyio/common";
import { parseJson5 } from '@iyio/json5';
import { format } from "date-fns";
import { ZodObject } from "zod";
import type { ConversationOptions } from "./Conversation.js";
import { ConvoError } from "./ConvoError.js";
import { ConvoExecutionContext } from "./ConvoExecutionContext.js";
import { ConvoDocumentReference } from "./convo-rag-types.js";
import { convoSystemMessages } from "./convo-system-messages.js";
import { ConvoBaseType, ConvoCompletion, ConvoCompletionMessage, ConvoCompletionService, ConvoFlowController, ConvoFunction, ConvoMessage, ConvoMessageModificationAction, ConvoMessageTemplate, ConvoMetadata, ConvoModelAlias, ConvoModelInfo, ConvoPrintFunction, ConvoReasoning, ConvoScope, ConvoScopeError, ConvoScopeFunction, ConvoStatement, ConvoStringTemplateLiteralOptions, ConvoTag, ConvoThreadFilter, ConvoTokenUsage, ConvoTranscriptionRequest, ConvoTranscriptionSupportRequest, ConvoType, FlatConvoConversation, FlatConvoConversationBase, FlatConvoMessage, OptionalConvoValue, ParsedContentJsonOrString, StandardConvoSystemMessage, convoFlowControllerKey, convoMessageSourceReferenceKey, convoObjFlag, convoScopeFunctionMarker, convoScopeParentKey, convoStringTemplateLiteralOptionsFlag } from "./convo-types.js";
import { ConvoGitFileStatus } from "./git/convo-git-types.js";

export const convoBodyFnName='__body';
export const convoArgsName='__args';
export const convoResultReturnName='__return';
export const convoResultErrorName='__error';
export const convoDisableAutoCompleteName='__disableAutoComplete';
export const convoStructFnName='struct';
export const convoNewFnName='new';
export const convoMapFnName='map';
export const convoArrayFnName='array';
export const convoJsonMapFnName='jsonMap';
export const convoJsonArrayFnName='jsonArray';
export const convoSwitchFnName='switch';
export const convoCaseFnName='case';
export const convoDefaultFnName='default';
export const convoTestFnName='test';
export const convoPipeFnName='pipe';
export const convoLocalFunctionModifier='local';
export const convoExternFunctionModifier='extern';
export const convoCallFunctionModifier='call';
export const convoInvokeFunctionModifier='invoke';
export const convoInvokeFunctionName='invoke';
export const convoGlobalRef='convo';
export const convoEnumFnName='enum';
export const convoMetadataKey=Symbol('convoMetadataKey');
export const convoCaptureMetadataTag='captureMetadata';
export const defaultConversationName='default';
export const defaultConvoNodeId='main';

/**
 * Finish reason of responses cut off by the max output tokens of a model
 */
export const convoTruncatedFinishReason='length';

/**
 * Reasoning format of the `reasoning_details` returned by OpenRouter and other OpenAI compatible APIs
 */
export const convoOpenAiReasoningFormat='openai-reasoning-details';

export const convoUtilModels={
    empty:'empty',
    echo:'echo',
} as const;

export const convoLogDir='.convo-lang-logs';

export const convoMsgModifiers={
    /**
     * When applied to the function the function is used as the default function of an agent
     */
    agent:'agent',
} as const;



export const convoScopedModifiers=[convoMsgModifiers.agent]

export const defaultConvoTask='default';

export const convoAnyModelName='__any__';

export const convoRagTemplatePlaceholder='$$RAG$$';

export const convoRoles={

    /**
     * Represents messages from the user
     */
    user:'user',

    /**
     * Represents messages from the LLM
     */
    assistant:'assistant',

    /**
     * System instruction messages
     */
    system:'system',

    /**
     * Groups messages together
     */
    group:'group',

    /**
     * Ends a group of messages
     */
    groupEnd:'groupEnd',

    /**
     * Used to add a prefix to the previous content message. Prefixes are not seen by the user.
     */
    prefix:'prefix',

    /**
     * Used to add a suffix to the previous content message. Suffixes are not seen by the user.
     */
    suffix:'suffix',

    /**
     * Appends content to the previous content message
     */
    append:'append',

    /**
     * Appends content to the last system message
     */
    appendSystem:'appendSystem',

    /**
     * Appends content to the last user message
     */
    appendUser:'appendUser',

    /**
     * Appends content to the last assistant message
     */
    appendAssistant:'appendAssistant',

    /**
     * Prepends content to the previous content message
     */
    prepend:'prepend',

    /**
     * Used to replace the content of the previous content message
     */
    replace:'replace',

    /**
     * Used to replace the content of the previous content message before sending to an LLM. The
     * user will continue to see the previous content message.
     */
    replaceForModel:'replaceForModel',

    /**
     * Used to display message evaluated by inline / thinking prompts
     */
    thinking:'thinking',

    /**
     * Used to set variables set within inline / thinking prompts
     */
    thinkingResult:'thinkingResult',

    /**
     * Contains RAG content
     */
    rag:'rag',

    /**
     * Used to define a prefix to add to rag messages
     */
    ragPrefix:'ragPrefix',

    /**
     * Used to define a suffix to add to rag messages
     */
    ragSuffix:'ragSuffix',

    /**
     * A message used as a template to insert RAG content into. The value $$RAG$$ will be used replaced with the actual rag content
     */
    ragTemplate:'ragTemplate',

    /**
     * importTemplate messages are used to format imported content such as markdown.
     */
    importTemplate:'importTemplate',

    /**
     * When encountered a conversation will executed the preceding message before continuing unless
     * preceded by a flushed message.
     */
    queue:'queue',

    /**
     * signals a queue has been flushed
     */
    flush:'flush',

    /**
     * Starts an insertion block. Insertion blocks are used to reorder messages in a flattened conversation.
     */
    insert:'insert',

    /**
     * Ends an insertion block.
     */
    insertEnd:'insertEnd',

    /**
     * No op role. Messages with this role are completely ignored
     */
    nop:'nop',

    /**
     * Used to track transform results including tokens used by transforms
     */
    transformResult:'transformResult',

    /**
     * Starts a parallel execution block
     */
    parallel:'parallel',

    /**
     * Ends a parallel execution block
     */
    parallelEnd:'parallelEnd',

    /**
     * Ends the definition of an agent
     */
    agentEnd:'agentEnd',

    call:'call',
    do:'do',
    result:'result',
    define:'define',
    debug:'debug',
    end:'end',

    /**
     * Used by the convo make build system to define a make target. `std://make.convo` must
     * be imported to function correctly
     */
    target:'target',

    /**
     * Used by the convo make build system to define target defaults and configure build options
     */
    make:'make',

    /**
     * Used by the convo make build system to define an app. `std://make.convo` must
     * be imported to function correctly
     */
    app:'app',

    /**
     * Used by the convo make build system to define a build stage. `std://make.convo` must
     * be imported to function correctly
     */
    stage:'stage',

    /**
     * Groups following nodes as a single graph. The context of the
     */
    graph:'graph',

    graphEnd:'graphEnd',

    /**
     * Defines the start of a node. Messages following the node will be part of the node.
     */
    node:'node',

    /**
     * Explicitly ends a node
     */
    nodeEnd:'nodeEnd',

    /**
     * Defines a node to goto by id
     */
    goto:'goto',

    /**
     * Indicates graph traversal has exited.
     */
    exitGraph:'exitGraph',

    /**
     * Graph exit route
     */
    exit:'exit',

    /**
     * Graph to route
     */
    to:'to',

    /**
     * Graph from route
     */
    from:'from',

    /**
     * A temporary message type use to pass convo source code.
     */
    _sourceRef:'_sourceRef',

    template:'template',
    templateEnd:'templateEnd',

    /**
     * Indicates a worker is ready to run
     */
    run:'run',

    /**
     * Sets a cache breakpoint
     */
    cacheBreakpoint:'cacheBreakpoint',

    /**
     * Starts an import wrapper. Replaces the call message of functions tagged with
     * `@messageWrapper startFileImport endFileImport`. When flattened, the message is merged into
     * the function result created by the following `endFileImport` message.
     */
    startFileImport:'startFileImport',

    /**
     * Ends an import wrapper. Replaces the result message of functions tagged with
     * `@messageWrapper startFileImport endFileImport`. Import tags are applied to this message,
     * and when flattened it becomes a function result.
     */
    endFileImport:'endFileImport',

    /**
     * Web search query. Replaces the call message of functions tagged with
     * `@messageWrapper searchWeb searchResult`.
     */
    searchWeb:'searchWeb',

    /**
     * A single web search result. Replaces the result message of functions tagged with
     * `@messageWrapper searchWeb searchResult`.
     */
    searchResult:'searchResult',

    /**
     * Reasoning returned by the model. The readable text is the content and the provider details
     * are stored in the `reasoningDetails` tag. Reasoning messages are not sent as content. When
     * `__sendReasoning` is true they are attached to the following assistant message or function
     * call and sent back to the model. The reasoning of the last assistant message is also sent
     * when the last user message has the `sendReasoning` tag.
     */
    reasoning:'reasoning',
} as const;

/**
 * List of built-in role that are allowed to be used with custom message handlers
 */
export const convoHandlerAllowedRoles=[
    convoRoles.make,
    convoRoles.target,
    convoRoles.app,
    convoRoles.stage,
] as const;

/**
 * Reserved role names in Convo-Lang that have special meaning and cannot be used as custom roles.
 * These roles are used for system functionality like function calls, execution blocks, and debugging.
 */
export const convoReservedRoles=[
    convoRoles.call,
    convoRoles.do,
    convoRoles.result,
    convoRoles.define,
    convoRoles.debug,
    convoRoles.end,
    convoRoles.thinking
] as const;

export const convoFunctions={
    queryImage:'queryImage',

    getState:'getState',

    /**
     * When called __rag with be set to true and and params passed will be added the the __ragParams
     * array. If __ragParams is not an array it will be set to an array first. Duplicated values
     * will not be added to __ragParams.
     */
    enableRag:'enableRag',

    /**
     * Disables and clears all rag params
     */
    clearRag:'clearRag',

    /**
     * Defines a form that a user can be guided through
     */
    defineForm:'defineForm',

    today:'today',

    uuid:'uuid',
    shortUuid:'shortUuid',

    getVar:'getVar',

    setVar:'setVar',

    idx:'idx',

    describeScene:'describeScene',

    readDoc:'readDoc',

    /**
     * States the default value of a variable.
     */
    setDefault:'setDefault',

    /**
     * Returns an XML list of agents available to the current conversation.
     */
    getAgentList:'getAgentList',

    /**
     * Explicitly enables a transform by name
     */
    enableTransform:'enableTransform',

    /**
     * Explicitly enables all transforms
     */
    enableAllTransforms:'enableAllTransforms',

    /**
     * Pushes a conversation task on to the task stack. The task will be display in the UI
     * while a completion is in progress
     */
    pushConvoTask:'pushConvoTask',

    /**
     * Pops the last convo task off the stack
     */
    popConvoTask:'popConvoTask',

    /**
     * Reads a JSON value from the virtual file system
     */
    fsReadJson:'fsReadJson',

    /**
     * Reads a file from the virtual file system and returns it as a base64 string
     */
    fsReadBase64:'fsReadBase64',

    /**
     * Reads a file from the virtual file system and returns it as a base64 url. This function can
     * be used to read files as images or other assets that get embedded as base 64 urls.
     *
     * @signature (path:string contentType?:string) -> string
     *
     * @example This is an image: ![image description]({{fsReadBase64Url("./images/example.png")}})
     */
    fsReadBase64Url:'fsReadBase64Url',

    /**
     * Similar to fsReadBase64Url but returns an image formatted as markdown
     *
     * @signature (path:string description?:string contentType?:string) -> string
     */
    fsReadBase64Image:'fsReadBase64Image',

    /**
     * Creates a markdown image from the given path and description. mdImg is an alias of `fsReadBase64Image`
     *
     * @signature (path:string description?:string contentType?:string) -> string
     */
    mdImg:'mdImg',

    /**
     * Writes a JSON value to the virtual file system and returns the written value.
     */
    fsWriteJson:'fsWriteJson',

    /**
     * Reads a string value from the virtual file system
     */
    fsRead:'fsRead',

    /**
     * Reads multiple files as a single string using a list of names and an optional pattern that
     * the each name is inserted into.
     */
    fsMultiRead:'fsMultiRead',

    /**
     * Writes a string value to the virtual file system and returns the written value.
     */
    fsWrite:'fsWrite',

    /**
     * Append a string value to the virtual file system and returns the written value.
     */
    fsAppend:'fsAppend',

    /**
     * Delete a file or directory from the virtual file system
     */
    fsRemove:'fsRemove',

    /**
     * Creates a directory in the virtual file system
     */
    fsMkDir:'fsMkDir',

    /**
     * Checks if a path exists in the virtual file system
     */
    fsExists:'fsExists',

    /**
     * Reads directory items
     */
    fsReadDir:'fsReadDir',

    /**
     * Returns the full and normalized path for the given value.
     */
    fsFullPath:'fsFullPath',

    /**
     * Returns the directory of the current convo file as a project root path, such as
     * `@/path/to/file/dir`. Files directly in the project root return `@/`. Returns undefined if
     * the file is outside of the project root.
     */
    getFileProjectDir:'getFileProjectDir',

    /**
     * Returns the path of the current convo file as a project root path, such as
     * `@/path/to/file/dir/file-name.ext`. Returns undefined if the file is outside of the
     * project root.
     */
    getFileProjectPath:'getFileProjectPath',
    /**
     * Joins file paths
     */
    joinPaths:'joinPaths',

    /**
     * Returns true if all values passed to the function are undefined
     */
    isUndefined:'isUndefined',

    /**
     * Returns the number of keys in an option
     */
    getObjKeyCount:'getObjKeyCount',

    /**
     * Returns the keys of an options
     */
    getObjKeys:'getObjKeys',

    /**
     * Returns the values of an options
     */
    getObjKeyValues:'getObjKeyValues',

    /**
     * Returns the passed in value as milliseconds
     */
    secondMs:'secondMs',

    /**
     * Returns the passed in value as milliseconds
     */
    minuteMs:'minuteMs',

    /**
     * Returns the passed in value as milliseconds
     */
    hourMs:'hourMs',

    /**
     * Returns the passed in value as milliseconds
     */
    dayMs:'dayMs',

    /**
     * Finds an item in an array using shallow comparison.
     */
    aryFindMatch:'aryFindMatch',

    /**
     * Finds an item's index in an array using shallow comparison.
     */
    aryFindIndex:'aryFindIndex',

    /**
     * Removes the first matching item in an array using shallow comparison.
     */
    aryRemoveMatch:'aryRemoveMatch',

    /**
     * Used by the convo make build system to define target defaults and build options
     */
    makeDefaults:'makeDefaults',

    /**
     * Used by the convo make build system to define a output to make
     */
    makeTarget:'makeTarget',

    /**
     * Defines a make app
     */
    makeApp:'makeApp',

    /**
     * Defines a make stage
     */
    makeStage:'makeStage',

    /**
     * Similar to the map function except unlabeled values are place the the `_` property
     */
    mapWithCapture:'mapWithCapture',

    /**
     * Used to access properties of a make target by path
     */
    mkt:'mkt',

    /**
     * Returns information about the current graph node or a node by step index.
     * Negative indexes can be used to return nodes indexed from the end of the node stack
     */
    getNodeInfo:'getNodeInfo',

    /**
     * Returns node input for the current graph node or a node by step index.
     * Negative indexes can be used to return nodes indexed from the end of the node stack
     */
    getNodeInput:'getNodeInput',


    /**
     * Configures the ConvoDb connection
     */
    dbConfig:'dbConfig',

    /**
     * Queries the ConvoDb
     */
    dbQueryNodes:'dbQueryNodes',

    /**
     * Returns nodes matching a given path. A wildcard path (path ending with /*) can return multiple
     * nodes
     */
    dbGetNodesByPath:'dbGetNodesByPath',

    /**
     * Gets the permissions from one node to another
     */
    dbGetNodePermission:'dbGetNodePermission',

    /**
     * Checks if one node has permission to another
     */
    dbCheckNodePermission:'dbCheckNodePermission',

    /**
     * Inserts a node
     */
    dbInsertNode:'dbInsertNode',

    /**
     * Updates a node
     */
    dbUpdateNode:'dbUpdateNode',

    /**
     * Deletes a node
     */
    dbDeleteNode:'dbDeleteNode',

    /**
     * Queries edges
     */
    dbQueryEdges:'dbQueryEdges',

    /**
     * Gets an edge by id
     */
    dbGetEdgeById:'dbGetEdgeById',

    /**
     * Inserts an edge
     */
    dbInsertEdge:'dbInsertEdge',

    /**
     * Updates an edge
     */
    dbUpdateEdge:'dbUpdateEdge',

    /**
     * Deletes an edge
     */
    dbDeleteEdge:'dbDeleteEdge',

    /**
     * Queries embeddings
     */
    dbQueryEmbeddings:'dbQueryEmbeddings',

    /**
     * Gets an embedding by id
     */
    dbGetEmbeddingById:'dbGetEmbeddingById',

    /**
     * Inserts an embedding
     */
    dbInsertEmbedding:'dbInsertEmbedding',

    /**
     * Updates an embedding
     */
    dbUpdateEmbedding:'dbUpdateEmbedding',

    /**
     * Deletes an embedding
     */
    dbDeleteEmbedding:'dbDeleteEmbedding',

    /**
     * Enables a caching behaviour
     * @usage enabledCaching(behaviour='default',model?:string)
     */
    enableCaching:'enableCaching',


} as const;

/**
 * reserved system variables
 */
export const convoVars={

    [convoResultReturnName]:convoResultReturnName,

    /**
     * Used to enabled prompt caching. A value of true will use the default prompt cached which
     * by default uses the `ConvoLocalStorageCache`. If assigned a string a cache with a matching
     * type will be used.
     */
    __cache:'__cache',

    /**
     * In environments that have access to the filesystem __cwd defines the current working directory.
     */
    __cwd:'__cwd',

    /**
     * Path to the main file that loaded the conversation
     */
    __mainFile:'__mainFile',

    /**
     * Absolute path to the project root. Paths starting with `@/` are relative to the project root.
     */
    __projectRoot:'__projectRoot',
    /**
     * Path to the current convo file
     */
    __file:'__file',

    /**
     * When set to true debugging information will be added to conversations.
     */
    __debug:'__debug',

    /**
     * Sets the default model
     */
    __model:'__model',

    /**
     * Sets the default completion endpoint
     */
    __endpoint:'__endpoint',

    /**
     * Endpoint to a convo compatible endpoint
     */
    __convoEndpoint:'__convoEndpoint',

    /**
     * API key to send to completions endpoint. The `apiKey` of the `FlatConvoConversationBase` will
     * be populated by this variable if defined.
     */
    __apiKey:'__apiKey',

    /**
     * Sets the default user id of the conversation
     */
    __userId:'__userId',

    /**
     * When set to true time tracking will be enabled.
     */
    __trackTime:'__trackTime',

    /**
     * When set to true token usage tracking will be enabled.
     */
    __trackTokenUsage:'__trackTokenUsage',

    /**
     * When set to true the model used as a completion provider will be tracked.
     */
    __trackModel:'__trackModel',

    /**
     * When defined __visionSystemMessage will be injected into the system message of conversations
     * with vision capabilities. __visionSystemMessage will override the default vision
     * system message.
     */
    __visionSystemMessage:'__visionSystemMessage',

    /**
     * The default system message used for completing vision requests. Vision requests are typically
     * completed in a separate conversation that supports vision messages. By default the system
     * message of the conversation that triggered the vision request will be used.
     */
    __visionServiceSystemMessage:'__visionServiceSystemMessage',

    /**
     * Response used with the system is not able to generate a vision response.
     */
    __defaultVisionResponse:'__defaultVisionResponse',

    /**
     * A reference to markdown vars.
     */
    __md:'__md',

    /**
     * Enables retrieval augmented generation (RAG). The value of the __rag can either be true,
     * false or a number. The value indicates the number of rag results that should be sent to the
     * LLM by default all rag message will be sent to the LLM. When setting the number of rag
     * messages to a fixed number only the last N number of rag messages will be sent to the LLM.
     * Setting __rag to a fixed number can help to reduce prompt size.
     */
    __rag:'__rag',

    /**
     * An object that will be passed to the rag callback of a conversation. If the value is not an
     * object it is ignored.
     */
    __ragParams:'__ragParams',

    /**
     * The tolerance that determines if matched rag content should be included as contact.
     */
    __ragTol:'__ragTol',

    /**
     * Sets the current thread filter. Can either be a string or a ConvoThreadFilter. If __threadFilter
     * is a string it will be converted into a filter that looks like `{includeThreads:[__threadId]}`.
     */
    __threadFilter:'__threadFilter',

    /**
     * A reference to a SceneCtrl that is capable of describing the current scene the user is viewing.
     */
    __sceneCtrl:'__sceneCtrl',

    /**
     * The last described scene added to the conversation
     */
    __lastDescribedScene:'__lastDescribedScene',

    /**
     * Used by agents to define the voice they use
     */
    __voice:'__voice',

    /**
     * used to indicate that forms have been enabled
     */
    __formsEnabled:'__formsEnabled',

    /**
     * Default array of forms
     */
    __forms:'__forms',

    /**
     * Array of transforms names that have explicity been enabled. Transforms are enabled by default
     * unless they have the `transformOptional` tag applied. Adding "all" to the list will explicity
     * enable all components.
     */
    __explicitlyEnabledTransforms:'__explicitlyEnabledTransforms',

    /**
     * Name of the currently executing trigger
     */
    __trigger:'__trigger',

    /**
     * If true inline prompt messages should be written to debug output
     */
    __debugInline:'__debugInline',

    /**
     * Controls the penalty for repeated tokens in completions.
     */
    __frequencyPenalty:'__frequencyPenalty',

    /**
     * Controls the penalty for new tokens based on their presence in the text so far.
     */
    __presencePenalty:'__presencePenalty',

    /**
     * If set, requests log probabilities of generated tokens.
     */
    __logprobs:'__logprobs',

    /**
     * Sets the maximum number of tokens to generate in a completion.
     */
    __maxTokens:'__maxTokens',

    /**
     * Indicates the level of reasoning effort to apply.
     */
    __reasoningEffort:'__reasoningEffort',

    /**
     * Sets the random seed for reproducible completions.
     */
    __seed:'__seed',

    /**
     * Specifies the service tier to use for completions.
     */
    __serviceTier:'__serviceTier',

    /**
     * Controls the randomness of completions (temperature parameter).
     */
    __temperature:'__temperature',

    /**
     * Controls the nucleus sampling parameter for completions (top_p).
     */
    __topP:'__topP',

    /**
     * Requests the log probabilities for the top tokens.
     */
    __topLogprobs:'__topLogprobs',

    /**
     * Controls the verbosity of the model's response.
     */
    __responseVerbosity:'__responseVerbosity',

    /**
     * Allows biasing the likelihood of specific tokens.
     */
    __logitBias:'__logitBias',

    /**
     * Object containing additional parameters to pass to the LLM.
     */
    __modelParams:'__modelParams',

    /**
     * Array of ConvoMakeApp objects
     */
    __makeDefaults:'__makeDefaults',

    /**
     * Array of ConvoMakeTargetDeclaration objects
     */
    __makeTargets:'__makeTargets',

    /**
     * Array of ConvoMakeApp objects
     */
    __makeApps:'__makeApps',

    /**
     * Array of ConvoMakeStage objects
     */
    __makeStages:'__makeStages',

    /**
     * Relative path to the make directory the current convo file was created in
     */
    __makeRoot:'__makeRoot',

    __makeFile:'__makeFile',

    __makeOut:'__makeOut',

    /**
     * Maps custom messages to handler functions
     */
    __messageHandlers:'__messageHandlers',

    /**
     * Name of a type to be used as the default json response type
     */
    __defaultResponseType:'__defaultResponseType',

    /**
     * Sets the default node context depth
     */
    __nodeContextDepth:'__nodeContextDepth',

    /**
     * Stores historical node information including each node input
     */
    __nodeStack:'__nodeStack',

    /**
     * A reference to a ConvoDb
     */
    __db:'__db',

    /**
     * A ConvoDb connection string
     */
    __dbConnection:'__dbConnection',

    __cacheBehaviors:'__cacheBehaviors',

    __importTemplates:'__importTemplates',

    __sessionId:'__sessionId',

    __templateForIndex:'__templateForIndex',

    /**
     * Array of file paths that will be added as `!file` imports to the next result message
     * written after a function call. The variable is cleared once the result message is written.
     */
    __resultImports:'__resultImports',

    /**
     * When true, file import functions are written as standard call and result messages instead
     * of `startFileImport` and `endFileImport` messages.
     */
    __disableImportWrappers:'__disableImportWrappers',

    /**
     * When true, web search functions are written as standard call and result messages instead
     * of `searchWeb` and `searchResult` messages.
     */
    __disableWebSearchWrapper:'__disableWebSearchWrapper',

    /**
     * When true, all functions tagged with `@messageWrapper` are written as standard call and
     * result messages.
     */
    __disableMessageWrappers:'__disableMessageWrappers',

    /**
     * When true, post response requests defined in a `POST_RESPONSE_REQUESTS` tag at the end of
     * assistant messages are handled. Set by the `std://post-response-requests.convo` import.
     */
    __enablePostResponseRequests:'__enablePostResponseRequests',

    /**
     * When true, `IMPORT_FILE_REQUEST` agent requests are converted to `!file` imports on the
     * next user message. Set by the `std://file-import-requests.convo` import.
     */
    __enableFileImportRequests:'__enableFileImportRequests',

    /**
     * When true, file import requests are allowed to import files outside of the project root.
     * By default those requests are commented out.
     */
    __allowImportRequestAboveRoot:'__allowImportRequestAboveRoot',

    /**
     * When true, reasoning returned by the model is written to the conversation as `reasoning`
     * messages but is not sent back to the model. Disabled by default. Reasoning is always written
     * when a response is cut off by the max output tokens of the model.
     */
    __trackReasoning:'__trackReasoning',

    /**
     * When true, reasoning is written to the conversation and sent back to the model with the
     * assistant messages and function calls it belongs to. Implicitly enables `__trackReasoning`
     * and overrides it when `__trackReasoning` is false. Disabled by default. The reasoning of the
     * last assistant message is also sent when the last user message has the `sendReasoning` tag.
     */
    __sendReasoning:'__sendReasoning',

    /**
     * When true, assistant messages ending with a `CONTINUE` post response request are
     * automatically continued. Set by the `std://auto-continue.convo` import.
     */
    __enableAutoContinue:'__enableAutoContinue',

    /**
     * Max number of completions added by auto continuing. The lowest of this variable and the
     * `maxAutoCompletions` conversation option is used. A value of -1 or null disables the max.
     * @default 10
     */
    __maxAutoCompletions:'__maxAutoCompletions',

    /**
     * When true, responses cut off by the max output tokens of the model are automatically
     * continued. Overrides the `autoContinueTruncated` conversation option.
     */
    __autoContinueTruncated:'__autoContinueTruncated',

} as const;

export const convoImportModifiers={
    /**
     * Only system messages should be imported
     */
    system:'system',

    /**
     * Content messages should be ignored
     */
    ignoreContent:'ignoreContent',

    /**
     * Merges the contents of multiple files into a single imports. This is useful when importing
     * multiple content files using a glob.
     */
    merge:'merge',

    /**
     * Lists imported files in a FILE_LIST xml tag in CSV format instead of importing their content.
     * The head of each file can be included using `!ls:{count}`
     */
    ls:'ls',

    /**
     * Displays imported files as a tree in a FILE_TREE xml tag instead of importing their content.
     * The head of each file can be included using `!tree:{count}`
     */
    tree:'tree',

    /**
     * Includes git ignored files when importing globs. By default git ignored files are excluded
     * from glob imports.
     */
    includeIgnored:'includeIgnored',

    /**
     * Imports binary files, such as images, as text content instead of data urls
     */
    raw:'raw',

    /**
     * Excludes files whose file name matches a star pattern or a regular expression. Regular
     * expressions start with a slash and can define flags after the closing slash.
     * Filters are applied in the order they are defined.
     * @example !exclude:*.ts
     * @example !exclude:/\.test\.ts$/i
     */
    exclude:'exclude',

    /**
     * Includes files whose file name matches a star pattern or a regular expression. Includes
     * only affect files excluded by preceding exclude filters.
     * @example !include:*-public.ts
     */
    include:'include',

    /**
     * Imports functions written in other languages as tools. Functions are defined using
     * comments starting with an `@convo` marker.
     */
    tools:'tools',

    /**
     * Used with `!tools`. The signatures of functions are defined in convo and the import only
     * provides their implementations. No convo is added by the import. Implicitly enables the
     * `!tools` modifier.
     */
    extern:'extern',
} as const;

/**
 * Used to indicate a result message will take over control flow
 */
export const convoControlResult=Symbol('convoControlResult');
export const convoControlResultKeys={
    source:'source',
    messages:'messages',
} as const;

export const defaultConvoRagTol=1.2;

/**
 * Default max number of web search results
 */
export const defaultConvoWebSearchLimit=5;

export const convoEvents={

    /**
     * Occurs when a user message is added to a conversation
     *
     * Functions listening to the `user` event will be called after user messages are
     * appended. The return value of the function will either replaces the content of the user
     * message or will be set as the messages prefix or suffix. If the function return false, null or
     * undefined it is ignored and the next function listening to the `user` event will be called.
     *
     * @usage (@)on user [replace|append|prepend|prefix|suffix] [condition]
     */
    user:'user',

    /**
     * Occurs when an assistant message is added to a conversation.
     *
     * Functions listening to the `assistant` event will be called after assistant messages are
     * appended. The return value of the function will either replaces the content of the assistant
     * message or will be set as the messages prefix or suffix. If the function return false, null or
     * undefined it is ignored and the next function listening to the `assistant` event will be called.
     *
     * @usage (@)on assistant [replace|append|prepend|prefix|suffix] [condition]
     */
    assistant:'assistant',
} as const;

export const convoTags={

    /**
     * When applied to a user message and the message is the last message in a conversation the message
     * is considered a conversation initializer.
     */
    init:'init',

    /**
     * Used to set the name of the message
     */
    name:'name',

    /**
     * Defines an event listener for a message. Functions tagged with `@on` will
     * be made local and not visible to LLMs.
     */
    on:'on',

    /**
     * Enable rag for a message. The value of the tag will be added as a rag path
     */
    ragForMsg:'ragForMsg',

    /**
     * Enables rag for the current conversation
     */
    rag:'rag',

    /**
     * Defines the start index and length of the actual rag content without prefix and suffix
     */
    ragContentRage:'ragContentRage',

    /**
     * Name of the server a message was created from.
     */
    fromMcp:'fromMcp',

    /**
     * Marks a message as a resource list from an MCP server
     */
    mcpResourceList:'mcpResourceList',

    /**
     * Manually labels a message
     */
    label:'label',

    /**
     * Clears all content messages that precede the messages with the exception of system messages.
     * If the value of "system" is given as the tags value system message will also be cleared.
     */
    clear:'clear',

    /**
     * Prevents a message from being clear when followed by a message with a `@clear` tag applied.
     */
    noClear:'noClear',

    /**
     * Enables caching for the message the tag is applied to. No value of a value of true will use
     * the default prompt cached which by default uses the `ConvoLocalStorageCache`. If assigned
     * a string a cache with a matching type will be used.
     */
    cache:'cache',

    /**
     * Controls the penalty for repeated tokens in completions for the message the tag is applied to.
     */
    frequencyPenalty:'frequencyPenalty',

    /**
     * Controls the penalty for new tokens based on their presence in the text so far for the message the tag is applied to.
     */
    presencePenalty:'presencePenalty',

    /**
     * If set, requests log probabilities of generated tokens for the message the tag is applied to.
     */
    logprobs:'logprobs',

    /**
     * Sets the maximum number of tokens to generate in a completion for the message the tag is applied to.
     */
    maxTokens:'maxTokens',

    /**
     * Indicates the level of reasoning effort to apply for the message the tag is applied to.
     */
    reasoningEffort:'reasoningEffort',

    /**
     * Sets the random seed for reproducible completions for the message the tag is applied to.
     */
    seed:'seed',

    /**
     * Specifies the service tier to use for completions for the message the tag is applied to.
     */
    serviceTier:'serviceTier',

    /**
     * Controls the randomness of completions (temperature parameter) for the message the tag is applied to.
     */
    temperature:'temperature',

    /**
     * Controls the nucleus sampling parameter for completions (top_p) for the message the tag is applied to.
     */
    topP:'topP',

    /**
     * Requests the log probabilities for the top tokens for the message the tag is applied to.
     */
    topLogprobs:'topLogprobs',

    /**
     * Controls the verbosity of the model's response for the message the tag is applied to.
     */
    responseVerbosity:'responseVerbosity',

    /**
     * Object containing additional parameters to pass to the LLM for the message the tag is applied to.
     */
    modelParams:'modelParams',

    /**
     * When applied to a function the return value of the function will not be used to generate a
     * new assistant message.
     */
    disableAutoComplete:'disableAutoComplete',

    /**
     * Disables triggers on the message the tag is applied to.
     */
    disableTriggers:'disableTriggers',

    /**
     * Forces a message to be included in triggers. If the tag defines a value the value will be used
     * to match which trigger the message is included in.
     */
    includeInTriggers:'includeInTriggers',

    /**
     * Excludes a message from being included in triggers. If the tag defines a value the value will
     * be used to match the trigger it is excluded from.
     */
    excludeFromTriggers:'excludeFromTriggers',

    /**
     * When applied to a content message the message will be appended to the conversation after calling the
     * function specified by the tag's value. When applied to a function message the content of the
     * tag will be appended as a user message.
     */
    afterCall:'afterCall',

    /**
     * When used with the `afterCall` tag the appended message will be hidden from the user but
     * visible to the LLM
     */
    afterCallHide:'afterCallHide',

    /**
     * When used with the `afterCall` tag the appended message will use the given role
     */
    afterCallRole:'afterCallRole',

    /**
     * Indicates a message was created by a afterCall tag
     */
    createdAfterCalling:'createdAfterCalling',

    /**
     * Applied to result values to indicate they will alter the control flow of a conversation.
     */
    controlResult:'controlResult',

    /**
     * Used to indicate that a message should be evaluated at the edge of a conversation with the
     * latest state. (@)edge is most commonly used with system message to ensure that all injected values
     * are updated with the latest state of the conversation.
     */
    edge:'edge',

    /**
     * Alias for (@)order 0
     */
    top:'top',

    /**
     * Moves the message to the end of the conversation just before the last user message. If there
     * is no user message the message is moved to the end of the conversation. Bottom messages are
     * evaluated as edge messages. Commonly used with system messages that display current state.
     */
    bottom:'bottom',

    /**
     * Sets the order which the tagged message appears. negative value are inserted form the end
     * of the conversation
     */
    order:'order',

    /**
     * Used to track the time messages are created.
     */
    time:'time',

    /**
     * Used to track how long a response took to generate. Only added along with the `time` tag.
     * Formatted as `{mm}:{ss}` rounded up to the next second. Durations under 1 second are
     * formatted as `00:00.{mmm}`.
     * @usage (@)duration {mm}:{ss}
     */
    duration:'duration',

    /**
     * Used to track the number of tokens a message used
     */
    tokenUsage:'tokenUsage',

    /**
     * Used to track the number of cached tokens a message used. Only added when tokens were
     * read from or written to the cache.
     * @usage (@)tokenUsageCache {readCount} / {writeCount}
     */
    tokenUsageCache:'tokenUsageCache',

    /**
     * Used to track the model used to generate completions
     */
    model:'model',

    /**
     * Sets the requested model to complete a message with
     */
    responseModel:'responseModel',

    /**
     * Used to track the endpoint to generate completions
     */
    endpoint:'endpoint',

    /**
     * Sets the requested endpoint to complete a message with
     */
    responseEndpoint:'responseEndpoint',

    /**
     * Sets the format as message should be responded to with.
     */
    responseFormat:'responseFormat',

    /**
     * Causes the response of the tagged message to be assigned to a variable
     */
    assign:'assign',

    /**
     * When used with a message the json tag is short and for `@responseFormat json`
     */
    json:'json',

    /**
     * The format of a message
     */
    format:'format',

    /**
     * Used to assign the content or jsonValue of a message to a variable
     */
    assignTo:'assignTo',

    /**
     * Used to enable capabilities. Only the first and last message in the conversation are used
     * to determine current capabilities. Multiple capability tags can be
     * applied to a message and multiple capabilities can be specified by separating them with a
     * comma.
     */
    capability:'capability',

    /**
     * Shorthand for `@capability vision`
     * Enables vision for all messages in a conversation
     */
    enableVision:'enableVision',

    /**
     * Shorthand for `@capability visionFunction`
     * The visionFunction capability adds vision support by passing vision messages to a vision model
     * and exposing vision capabilities as a function.
     */
    enabledVisionFunction:'enabledVisionFunction',

    /**
     * Enables vision for the message the tag is applied to
     */
    vision:'vision',

    /**
     * Sets the task a message is part of. By default messages are part of the "default" task
     */
    task:'task',

    /**
     * Can be used by functions to display a task message while the function is executing.
     */
    taskName:'taskName',

    /**
     * Can be used by functions to display a task message while the function is executing.
     */
    taskDescription:'taskDescription',

    /**
     * Sets the max number of non-system messages that should be included in a task completion
     */
    maxTaskMessageCount:'maxTaskMessageCount',

    /**
     * Defines what triggers a task
     */
    taskTrigger:'taskTrigger',

    /**
     * Defines a message as a template
     */
    template:'template',

    /**
     * used to track the name of templates used to generate messages
     */
    sourceTemplate:'sourceTemplate',

    /**
     * Used to mark a message as a component. The value can be "render" or "input". The default
     * value is "render" if no value is given. When the "input" value is used the rendered component
     * will take input from a user then write the input received to the executing conversation.
     */
    component:'component',

    /**
     * When applied to a message the message should be rendered but not sent to LLMs
     */
    renderOnly:'renderOnly',

    /**
     * Controls where a message is rendered. By default messages are rendered in the default chat
     * view, but applications can define different render targets.
     */
    renderTarget:'renderTarget',

    /**
     * Sets the renderTarget of the message to "hidden"
     */
    hidden:'hidden',

    toolId:'toolId',

    /**
     * When applied to the last content or component messages auto scrolling will be disabled
     */
    disableAutoScroll:'disableAutoScroll',

    /**
     * When applied to a message the content of the message will be parsed as markdown
     */
    markdown:'markdown',

    /**
     * When applied to a message the content of the message will be parsed as markdown and the
     * elements of the markdown will be auto assigned to vars
     */
    markdownVars:'markdownVars',

    /**
     * When applied to a message the message is conditionally added to the flattened view of a
     * conversation. When the condition is false the message will not be visible to the user
     * or the LLM.
     *
     * @note The example below uses (@) instead of the at symbol because of a limitation of jsdoc.
     *
     * The example below will only render and send the second system message to the LLM
     * @example
     *
     * ``` convo
     * > define
     * animal = 'dog'
     *
     * (@)condition animal frog
     * > system
     * You are a frog and you like to hop around.
     *
     * (@)condition animal dog
     * > system
     * You are a dog and you like to eat dirt.
     * ```
     */
    condition:'condition',

    /**
     * When applied to a message the message is completely disregarded and removed from the conversation
     */
    disabled:'disabled',

    /**
     * Reference to a document related to a message. Typically used with RAG.
     */
    docRef:'docRef',

    /**
     * When applied to a message the message becomes a clickable suggestion that when clicked will
     * add a new user message with the content of the message. If the suggestion tag defines a value
     * that value will be displayed on the clickable button instead of the message content but the
     * message content will still be used as the user messaged added to the conversation when clicked.
     * Suggestion message are render only and not seen by LLMs.
     */
    suggestion:'suggestion',

    /**
     * A title display above a group of suggestions
     */
    suggestionTitle:'suggestionTitle',

    /**
     * A function to call when a suggestion is selected by the user instead of sending message to LLM
     */
    suggestionCallback:'suggestionCallback',

    /**
     * Sets the threadId of the current message and all following messages. Using the `@thread` tag
     * without a value will clear the current thread id.
     */
    thread:'thread',

    /**
     * Defines a path to write a messages output to
     */
    output:'output',

    /**
     * Used to mark a function as an error callback
     */
    errorCallback:'errorCallback',

    /**
     * Used to import external convo script code or other resource types.
     *
     * @usage
     * (@)import [type[:label]] url
     */
    import:'import',

    /**
     * Matches an import by path. The match value can use wild cards are be a regular expression.
     * Regular expressions start with a (!) followed by a space then the regular expression pattern
     *
     * @example // By path
     * (@)importMatch ./company-policies.md
     *
     * @example // wildcard
     * (@)importMatch *policies.md
     *
     * @example // regular expression
     * (@)importMatch ! policies\.(md|mdx)$
     */
    importMatch:'importMatch',

    importRole:'importRole',

    /**
     * When applied to a function, calls to the function are written using custom call and result
     * roles instead of call and result messages. A message wrapper handler registered by an
     * imported module must exist for the roles.
     * @usage (@)messageWrapper {callRole} {resultRole}
     */
    messageWrapper:'messageWrapper',

    /**
     * Link to the source of a web search result
     */
    sourceLink:'sourceLink',

    /**
     * Applied to the result message written when a web search returns no results
     */
    emptySearchResult:'emptySearchResult',

    /**
     * Max number of results of a web search
     */
    limit:'limit',

    /**
     * Number of results skipped by a web search
     */
    offset:'offset',

    /**
     * Indicates the content of the page each web search result links to was included
     */
    includeLinkTarget:'includeLinkTarget',

    /**
     * Causes a message to be concatenated with the previous message. Both the message the tag
     * is attached to and the previous message must be content messages or the tag is ignored.
     * When a message is concatenated to another message all other tags except the condition
     * tag are ignored.
     */
    concat:'concat',

    /**
     * Instructs the LLM to call the specified function. The values "none", "required", "auto" have
     * a special meaning. If no name is given the special "required" value is used.
     * - none: tells the LLM to not call any functions
     * - required: tells the LLM it must call a function, any function.
     * - auto: tells the LLM it can call a function respond with a text response. This is the default behaviour.
     */
    call:'call',

    /**
     * Causes the message to be evaluated as code. The code should be contained in a markdown code block.
     */
    eval:'eval',

    /**
     * Id of the user that created the message
     */
    userId:'userId',

    /**
     * Causes all white space in a content message to be preserved. By define all content message
     * whitespace is preserved.
     */
    preSpace:'preSpace',

    /**
     * Indicates a message is the system message used to give an LLM instructions on how to use
     * agents
     */
    agentSystem:'agentSystem',

    /**
     * Defines capabilities for a message
     */
    cap:'cap',

    /**
     * Conversation ID
     */
    cid:'cid',

    /**
     * Adds a message to a transform group. Transform groups are used to transform assistant output.
     * The transform tags value can be the name of a type or empty. Transform groups are ran after all
     * text responses from the assistant. Transform messages are not added to the flattened conversation.
     */
    transform:'transform',

    /**
     * Sets the name of the transform group a message will be added to when the transform tag is used.
     */
    transformGroup:'transformGroup',

    /**
     * If present on a transform message the source message processed will be hidden from the user
     * but still visible to the LLM
     */
    transformHideSource:'transformHideSource',

    /**
     * Overrides `transformHideSource` and `transformRemoveSource`
     */
    transformKeepSource:'transformKeepSource',

    /**
     * If present on a transform message the source message processed will not be added to the
     * conversation
     */
    transformRemoveSource:'transformRemoveSource',

    /**
     * If present the transformed message has the `renderOnly` tag applied to it causing it to be
     * visible to the user but not the LLM.
     */
    transformRenderOnly:'transformRenderOnly',

    /**
     * A transform condition that will control if the component tag can be passed to the created message
     */
    transformComponentCondition:'transformComponentCondition',

    /**
     * Messages created by the transform will include the defined tag
     * @example (@)transformTag renderTarget sideBar
     */
    transformTag:'transformTag',

    /**
     * A shortcut tag combines the `transform`, `transformTag`, `transformRenderOnly`, `transformComponentCondition`
     * and `transformHideSource` tags to create a transform that renders a
     * component based on the data structure of a named
     * struct.
     * @usage (@)transformComponent [groupName] {componentName} {propType} [?[!] condition]
     *
     * Renders the CarView component after every assistant message. The transform is using the default transform group.
     * @example (@)transformComponent CarView CarProps
     *
     * Renders the CatPickerView component if the transformed message is a json object with the "type" key is set to cat.
     * The transform is in the CatPicker transform group.
     * @example (@)transformComponent CatPicker CatPickerView AnimalPrefs ? type cat
     *
     * Renders the AnimalsOtherThanPickerView component if the transformed message is a json object with the "type" key is NOT set to cat.
     * The transform is in the default transform group.
     * @example (@)transformComponent AnimalsOtherThanPickerView AnimalPrefs ?! type cat
     */
    transformComponent:'transformComponent',

    /**
     * Applied to messages created by a transform
     */
    createdByTransform:'createdByTransform',

    /**
     * When applied to a message the message will be included in all transform prompts. It is common
     * to apply includeInTransforms to system messages
     */
    includeInTransforms:'includeInTransforms',

    /**
     * Describes what the result of the transform is
     */
    transformDescription:'transformDescription',

    /**
     * If applied to a transform message it will not be passed through a filter prompt
     */
    transformRequired:'transformRequired',

    /**
     * When applied to a message the transform filter will be used to select which transforms to
     * to select. The default filter will list all transform groups and their descriptions to select
     * the best fitting transform for the assistants response
     */
    transformFilter:'transformFilter',

    /**
     * If applied to a transform message the transform must be explicity enabled applying the `enableTransform`
     * tag to another message or calling the enableTransform function.
     */
    transformOptional:'transformOptional',

    /**
     * Applied to transform output messages when overwritten by a transform with a higher priority
     */
    overwrittenByTransform:'overwrittenByTransform',

    /**
     * Explicitly enables a transform. Transforms are enabled by default unless the transform has
     * the `transformOptional` tag applied.
     */
    enableTransform:'enableTransform',

    /**
     * Defines a component to render a function result
     */
    renderer:'renderer',

    /**
     * Indicates a message is a standard system message. Standard system messages are used to
     * implement common patterns such as the moderator pattern.
     */
    stdSystem:'stdSystem',

    /**
     * Prevents a message from accepting modifiers and allows modifiers to flow through the message
     */
    disableModifiers:'disableModifiers',

    /**
     * Attached to a message to indicate the user has reached their limit of tokens
     */
    tokenLimit:'tokenLimit',

    /**
     * When applied to a node message a `to` route for is added to the node.
     */
    to:'to',

    /**
     * When applied to a node message a `from` route for is added to the node.
     */
    from:'from',

    /**
     * When applied to a node message an `exit` route for is added to the node.
     */
    exit:'exit',

    /**
     * Used by graph messages to mark their default entry node
     */
    entryNode:'entryNode',

    /**
     * Controls the LLM model used to evaluate route conditions.
     */
    routingModel:'routingModel',

    /**
     * When applied to a node message forking node execution is allowed. When execution is allowed
     * to be forked all routes with a true condition will be taken and if more than one route is
     * taken a new conversation will be created.
     */
    fork:'fork',

    /**
     * Controls the number of node contexts to include in the context of the node.
     */
    contextDepth:'contextDepth',

    /**
     * Causes a content message to be included in node execution context. By Default all non-node
     * messages are excluded from node execution context.
     */
    includeInNodes:'includeInNodes',

    /**
     * Defines the input type expected by a node. If the input for a node does not match
     * its input type the input will attempted to be converted using natural language
     */
    inputType:'inputType',

    /**
     * Indicates a message is the result of input conversation
     */
    inputConversation:'inputConversation',

    /**
     * Use to mark a function as a message handler. Functions tagged with `@messageHandler` will
     * be made local and not visible to LLMs.
     */
    messageHandler:'messageHandler',

    /**
     * Name of the prop that the head value of handles messages are passed to.
     * @default "name"
     */
    messageHandlerHeadProp:'messageHandlerHeadProp',

    /**
     * When applied to a message handler the handler will assume the location of the message
     * the handler is handling
     */
    assumeHandledMessageLocation:'assumeHandledMessageLocation',

    /**
     * Enables auto memory management in works
     */
    autoMemory:'autoMemory',

    /**
     * Causes the output of a message to be saved as a workers memory
     */
    saveMemory:'saveMemory',

    /**
     * JSON containing the format and provider details of a reasoning message
     */
    reasoningDetails:'reasoningDetails',

    /**
     * Reason the model stopped generating. A value of `length` indicates the response was cut off
     * by the max output tokens of the model.
     */
    finishReason:'finishReason',

    /**
     * Applied to assistant messages cut off by the max output tokens of the model. The value is
     * the number of output tokens generated and is only defined when reported by the provider.
     */
    maxTokensReached:'maxTokensReached',

    /**
     * When applied to the last user message of a conversation the reasoning of the preceding
     * assistant message is sent back to the model. The value describes why the reasoning is sent.
     */
    sendReasoning:'sendReasoning',

    /**
     * Applied to user messages appended when an assistant message requests to continue using a
     * `CONTINUE` post response request
     */
    autoContinue:'autoContinue',

    /**
     * Applied in place of the `autoContinue` tag when the max number of auto completions has been
     * reached. Completing the conversation continues and starts the auto continue loop again.
     */
    maxAutoCompletionsReached:'maxAutoCompletionsReached',

} as const;

/**
 * Functions marked with tags defined in `localFunctionTags` will be marked as local and not visible
 * to LLMs.
 */
export const localFunctionTags:string[]=[
    convoTags.on,
    convoTags.messageHandler,
]

/**
 * Tags that are allowed to have dynamic expressions as the value when using the equals operator.
 * @example (@)condition = eq(name "Bob")
 */
export const convoDynamicTags:string[]=[
    convoTags.condition,
    convoTags.disabled,
    convoTags.taskName,
    convoTags.taskDescription,
    convoTags.json,
    convoTags.to,
    convoTags.from,
    convoTags.exit,
    convoTags.on,
];

/**
 * Tags who's first word on its value will be used as a label
 */
export const convoLabeledTags:string[]=[
    convoTags.to,
    convoTags.from,
];

/**
 * Tags who's dynamic values will not be evaled when flattening. This can be useful when defining
 * tags who's dynamic value will be used out of line of the flattening of a conversation.
 */
export const convoDisableStatementEvalTags:string[]=[
    convoTags.to,
    convoTags.from,
    convoTags.exit,
]

/**
 * Tags whom have a dynamic expression will be evaluated as an anonymous type
 */
export const convoAnonTypeTags:string[]=[
    convoTags.json,
]

/**
 * Prefix used to define anonymous types
 */
export const convoAnonTypePrefix='AnonType_';

/**
 * JSDoc tags can be used in combination with the Convo-Lang CLI to import types, components and
 * functions from TypeScript.
 */
export const convoJsDocTags={
    /**
     * Marks a function or class as a convo component
     */
    convoComponent:'convoComponent',

    /**
     * When used with a component the source message that gets transform into the component should be
     * kept visible in the conversation
     */
    convoKeepSource:'convoKeepSource',

    /**
     * Used to ignore properties in a type
     */
    convoIgnore:'convoIgnore',

    /**
     * Marks a interface or type as a type to define in convo
     */
    convoType:'convoType',

    /**
     * Marks a function as a function to define in convo
     */
    convoFn:'convoFn',

    /**
     * Used with the convoFn tag to mark a function as local. When a function is local it is not
     * exposed to the LLM but can be called from convo scripts.
     */
    convoLocal:'convoLocal'

} as const;

export const convoTaskTriggers={
    /**
     * Triggers a text message is received. Function calls will to trigger.
     */
    onResponse:'onResponse'
} as const;

export const commonConvoCacheTypes={
    localStorage:'localStorage',
    memory:'memory',
    vfs:'vfs',
    userVfs:'userVfs',
}

/**
 * In the browser the default cache type is local storage and on the backend vfs is the default cache type.
 */
export const defaultConvoCacheType=globalThis.window?commonConvoCacheTypes.localStorage:commonConvoCacheTypes.vfs;

export const convoDateFormat="yyyy-MM-dd'T'HH:mm:ssxxx";

export const defaultConvoRenderTarget='default';

export const defaultConvoTransformGroup='default';

export const convoStdImportPrefix='std://';

export const getConvoDateString=(date:Date|number=new Date()):string=>{
    return format(date,convoDateFormat);
}

/**
 * Formats a duration as `{mm}:{ss}` padded with zeros. Durations are rounded up to the next
 * second. Durations under 1 second are formatted as fractions of a second `00:00.{mmm}`.
 * @example convoDurationToString(65200) // '01:06'
 * @example convoDurationToString(432) // '00:00.432'
 */
export const convoDurationToString=(durationMs:number):string=>{
    durationMs=Math.max(0,Math.ceil(durationMs));
    if(durationMs<1000){
        return `00:00.${durationMs.toString().padStart(3,'0')}`;
    }
    const totalSeconds=Math.ceil(durationMs/1000);
    const minutes=Math.floor(totalSeconds/60);
    const seconds=totalSeconds%60;
    return `${minutes.toString().padStart(2,'0')}:${seconds.toString().padStart(2,'0')}`;
}

export const defaultConvoVisionSystemMessage=(
    'If the user references a markdown image without a '+
    'description or the description can not answer the user\'s question or '+
    `complete the user\`s request call the ${convoFunctions.queryImage} function. `+
    'Do not use the URL of the image to make any assumptions about the image.'
);

export const defaultConvoVisionResponse='Unable to answer or respond to questions or requests for the given image or images';

export const allowedConvoDefinitionFunctions=[
    convoNewFnName,
    convoStructFnName,
    convoMapFnName,
    convoFunctions.mapWithCapture,
    convoArrayFnName,
    convoEnumFnName,
    convoJsonMapFnName,
    convoJsonArrayFnName,
    convoFunctions.getState,
    convoFunctions.enableRag,
    convoFunctions.clearRag,
    convoFunctions.defineForm,
    convoFunctions.uuid,
    convoFunctions.shortUuid,
    convoFunctions.getVar,
    convoFunctions.setVar,
    convoFunctions.idx,
    convoFunctions.setDefault,
    convoFunctions.enableTransform,
    convoFunctions.enableAllTransforms,
    convoFunctions.isUndefined,
    convoFunctions.secondMs,
    convoFunctions.minuteMs,
    convoFunctions.hourMs,
    convoFunctions.dayMs,
    convoFunctions.aryFindMatch,
    convoFunctions.aryRemoveMatch,
    convoFunctions.dbConfig,
    convoFunctions.enableCaching,
    'merge',
    'print',
    'setObjDefaults',
    'is',
    'and',
    'or',
    'not',
    'no',
    'neq',
    'eq',
    'gt',
    'gte',
    'lt',
    'lte',
    'isIn',
    'contains',
    'regexMatch',
    'starMatch',
    'deepCompare',
    'add',
    'sub',
    'mul',
    'div',
    'mod',
    'pow',
    'inc',
    'dec',
    'rand',
    'now',
    'dateTime',
    'encodeURI',
    'encodeURIComponent',

] as const;

export const passthroughConvoInputType='FlatConvoConversation';

export const passthroughConvoOutputType='ConvoCompletionMessageAry';


export const createOptionalConvoValue=(value:any):OptionalConvoValue=>{
    return {
        [convoObjFlag]:'optional',
        value,
    }
}

export const createConvoType=(typeDef:Omit<ConvoType,typeof convoObjFlag>):ConvoType=>{
    (typeDef as ConvoType)[convoObjFlag]='type';
    return typeDef as ConvoType;
}
export const createConvoBaseTypeDef=(type:ConvoBaseType):ConvoType=>{
    return {
        [convoObjFlag]:'type',
        type,
    }
}

export const makeAnyConvoType=<T>(type:ConvoBaseType,value:T):T=>{
    if(!value){
        return value;
    }
    (value as any)[convoObjFlag]='type';
    (value as any)['type']=type;
    return value;
}

interface CreateConvoScopeFunctionOverloads
{
    ():ConvoScopeFunction;
    (fn:ConvoScopeFunction):ConvoScopeFunction;
    (flowCtrl:ConvoFlowController,fn?:ConvoScopeFunction):ConvoScopeFunction;
}

export const createConvoScopeFunction:CreateConvoScopeFunctionOverloads=(
    fnOrCtrl?:ConvoFlowController|ConvoScopeFunction,
    fn?:ConvoScopeFunction
):ConvoScopeFunction=>{
    if(typeof fnOrCtrl === 'function'){
        (fnOrCtrl as any)[convoScopeFunctionMarker]=true;
        return fnOrCtrl;
    }
    if(!fn){
        fn=(scope)=>scope.paramValues?scope.paramValues[scope.paramValues.length-1]:undefined;
    }
    if(fnOrCtrl){
        (fn as any)[convoFlowControllerKey]=fnOrCtrl;
    }
    (fn as any)[convoScopeFunctionMarker]=true;
    return fn;
}

export const getConvoBufferedOutputScope=(from:ConvoScope):ConvoScope|undefined=>{
    let scope:ConvoScope|undefined=from;
    while(scope && !scope.outputBuffer){
        scope=scope[convoScopeParentKey];
    }
    return scope;
}

export const isConvoScopeFunction=(value:any):value is ConvoScopeFunction=>{
    return (value && value[convoScopeFunctionMarker])?true:false;
}

export const setConvoScopeError=(scope:ConvoScope|null|undefined,error:ConvoScopeError|string)=>{
    if(typeof error === 'string'){
        error={
            message:error,
            statement:scope?.s,
        }
    }
    if(!scope){
        throw error;
    }
    scope.error=error;
    if(scope.onError){
        const oe=scope.onError;
        delete scope.onError;
        delete scope.onComplete;
        for(let i=0;i<oe.length;i++){
            oe[i]?.(error);
        }
    }
}

const notWord=/\W/g;
const newline=/[\n\r]/g;
const multiTagReg=/^(\w+)__\d+$/;

export const convoTagMapToCode=(tagsMap:Record<string,string|undefined>,append='',tab=''):string=>{
    const out:string[]=[];
    for(const e in tagsMap){
        const v=tagsMap[e];
        const nameMatch=multiTagReg.exec(e);
        out.push(`${tab}@${(nameMatch?.[1]??e).replace(notWord,'_')}${v?' '+v.replace(newline,' '):''}`)
    }
    return out.join('\n')+append
}

export const containsConvoTag=(tags:ConvoTag[]|null|undefined,tagName:string):boolean=>{
    if(!tags){
        return false;
    }
    for(let i=0;i<tags.length;i++){
        if(tags[i]?.name===tagName){
            return true;
        }
    }
    return false;
}

export const getConvoTag=(tags:ConvoTag[]|null|undefined,tagName:string):ConvoTag|undefined=>{
    if(!tags){
        return undefined;
    }
    for(let i=0;i<tags.length;i++){
        const tag=tags[i];
        if(tag?.name===tagName){
            return tag;
        }
    }
    return undefined;
}

/**
 * Returns the reasoning of a `reasoning` message. The format and details are read from the
 * `reasoningDetails` tag.
 */
export const getConvoMessageReasoning=(msg:ConvoMessage):ConvoReasoning=>{
    const value=getConvoTag(msg.tags,convoTags.reasoningDetails)?.value;
    let reasoning:ConvoReasoning={};
    if(value){
        try{
            reasoning=JSON.parse(value);
        }catch{
            //
        }
    }
    return {...reasoning,text:msg.content||undefined};
}

export const getConvoFnMessageByTag=(tag:string,messages:ConvoMessage[]|null|undefined,startIndex=0):ConvoMessage|undefined=>{
    if(!messages){
        return undefined;
    }
    for(let i=startIndex;i<messages.length;i++){
        const msg=messages[i];
        if(!msg || !msg.tags || !msg.fn || msg.fn.call){
            continue;
        }
        for(const t of msg.tags){
            if(t.name===tag){
                return msg;
            }
        }
    }
    return undefined;
}

export interface FindConvoMessageOptions
{
    tag?:string;
    tagValue?:string;
    role?:string;
    startIndex?:number;
}
export const findConvoMessage=(messages:ConvoMessage[]|null|undefined,{
    tag,
    tagValue,
    role,
    startIndex=0,
}:FindConvoMessageOptions):ConvoMessage|undefined=>{
    if(!messages){
        return undefined;
    }
    for(let i=startIndex;i<messages.length;i++){
        const msg=messages[i];
        if(!msg || !msg.tags || (role!==undefined && msg.role!==role)){
            continue;
        }
        if(tag!==undefined){
            for(const t of msg.tags){
                if( t.name===tag &&
                    (tagValue===undefined?true:t.value===tagValue)
                ){
                    return msg;
                }
            }
            continue;
        }

        return msg;
    }
    return undefined;
}

export const getConvoFnByTag=(tag:string,messages:ConvoMessage[]|null|undefined,startIndex=0):ConvoFunction|undefined=>{
    return getConvoFnMessageByTag(tag,messages,startIndex)?.fn;
}

export const convoTagsToMap=(tags:ConvoTag[],exe:ConvoExecutionContext):Record<string,string|undefined>=>{
    const map:Record<string,string|undefined>={};
    for(const t of tags){
        let name=t.name;
        if(name in map){
            let i=2;
            while(`${t.name}__${i}` in map){
                i++;
            }
            name=`${t.name}__${i}`;
        }

        if(t.statement){
            const values=exe.getTagStatementValue(t);
            let value:any;
            if(values.length===1){
                let value=values[0];
                if(value && typeof value === 'object'){
                    value=JSON.stringify(value);
                }
            }else{
                value=JSON.stringify(value);
            }
            if(value===false || value===null || value===undefined){
                map[name]=undefined;
            }else{
                map[name]=value+'';
            }
        }else{
            map[name]=t.value;
        }
    }
    return map;
}


export const mapToConvoTags=(map:Record<string,string|undefined>):ConvoTag[]=>{
    const tags:ConvoTag[]=[];
    for(const e in map){
        tags.push({
            name:e,
            value:map[e]
        })
    }
    return tags;
}

export const getFlatConvoTagValues=(name:string,tags:Record<string,string|undefined>|null|undefined):string[]=>{
    const values:string[]=[];
    if(!tags || !(name in tags)){
        return values;
    }
    values.push(tags[name]??'');
    let i=2;
    while(`${name}__${i}` in tags){
        i++;
        values.push(tags[`${name}__${i}`]??'');
    }
    return values;
}


const transformTagReg=/^\s*(\w+)(.*)/;
export const parseConvoTransformTag=(value:string):ConvoTag|undefined=>{
    const match=transformTagReg.exec(value);
    if(!match){
        return undefined;
    }
    return {
        name:match[1]??'',
        value:match[2]?.trim(),
    }
}

export const createConvoMetadataForStatement=(statement:ConvoStatement):ConvoMetadata=>{
    return {
        name:(
            (statement.set && !statement.setPath)?
                statement.set
            :statement.label?
                statement.label
            :
                undefined
        ),
        comment:statement.comment,
        tags:statement.tags,
    };
}

export const getConvoMetadata=(value:any):ConvoMetadata|undefined=>{
    return value?.[convoMetadataKey];
}

export const getConvoStructPropertyCount=(value:any):number=>{
    const metadata=getConvoMetadata(value);
    return metadata?.properties?getObjKeyCount(metadata.properties):0;
}

export const convoLabeledScopeFnParamsToObj=(
    scope:ConvoScope,
    fnParams:ConvoStatement[],
):Record<string,any>=>{
    return convoParamsToObj(scope,undefined,false,fnParams);
}

export const convoLabeledScopeParamsToObj=(
    scope:ConvoScope,
):Record<string,any>=>{
    return convoParamsToObj(scope,undefined,false);
}

export const convoParamsToObj=(
    scope:ConvoScope,
    unlabeledMap?:string[],
    unlabeledKey:string|boolean=true,
    fallbackFnParams?:ConvoStatement[]
):Record<string,any>=>{
    const obj:Record<string,any>={};
    const labels=scope.labels;
    let metadata:ConvoMetadata|undefined=undefined;
    if(scope.cm || (scope.s.tags && containsConvoTag(scope.s.tags,convoCaptureMetadataTag))){
        metadata=createConvoMetadataForStatement(scope.s);
        metadata.properties={};
        (obj as any)[convoMetadataKey]=metadata;
    }
    const labeled:number[]=[];
    let hasLabels=false;
    if(labels){
        for(const e in labels){
            hasLabels=true;
            const label=labels[e];
            if(label===undefined){
                continue;
            }
            const isOptional=typeof label === 'object'
            const index=isOptional?label.value:label;
            if(index!==undefined){
                labeled.push(index);
                const v=scope.paramValues?.[index]
                obj[e]=isOptional?createOptionalConvoValue(v):v;

                if(metadata?.properties && scope.s.params){
                    const propStatement=scope.s.params[index];
                    if(propStatement){
                        metadata.properties[e]={
                            name:e,
                            comment:propStatement.comment,
                            tags:propStatement.tags
                        }
                    }
                }

            }
        }
    }
    if(unlabeledKey){
        const values:any[]=[];
        if(scope.paramValues){
            for(let i=0;i<scope.paramValues.length;i++){
                if(!labeled.includes(i)){
                    values.push(scope.paramValues[i]);
                }
            }
        }
        obj[unlabeledKey===true?'_':unlabeledKey]=values;
        if(unlabeledMap){
            for(let i=0;i<unlabeledMap.length;i++){
                const key=unlabeledMap[i]??'';
                if(obj[key]===undefined){
                    obj[key]=values[i];
                }

            }
        }
    }else if(!hasLabels && fallbackFnParams && scope.paramValues){
        for(let i=0;i<fallbackFnParams.length;i++){
            const p=fallbackFnParams[i];
            const v=scope.paramValues[i];
            if(!p?.label || v===undefined){
                continue;
            }
            obj[p.label]=v;
        }
    }
    return obj;
}

export const isReservedConvoRole=(role:string)=>{
    return convoReservedRoles.includes(role as any);
}

export const isValidConvoRole=(role:string)=>{
    return /^\w+$/.test(role);
}

export const isValidConvoIdentifier=(role:string)=>{
    return /^[a-z]\w*$/.test(role);
}

export const formatConvoMessage=(role:string,content:string,prefix=''):string=>{
    if(!isValidConvoRole(role)){
        throw new ConvoError('invalid-role',undefined,`(${role}) is not a valid role`);
    }
    if(isReservedConvoRole(role)){
        throw new ConvoError('use-of-reserved-role-not-allowed',undefined,`${role} is a reserved role`);
    }
    return `${prefix}> ${role}\n${escapeConvoMessageContent(content)}`;
}

export interface EscapeConvoMessageContentOptions
{
    removeNewLines?:boolean;
}

export const escapeConvo=(content:string|null|undefined,isStartOfMessage=true,options?:EscapeConvoMessageContentOptions):string=>{
    // todo escape tags at end of message

    if(typeof content !== 'string'){
        content=''+content;
    }

    if(!content){
        return '';
    }

    if(content.includes('{{')){
        content=content.replace(/(\\*)\{\{/g,(_,slashes:string)=>{
            if(!(slashes.length%2)){
                return slashes+'\\{{';
            }else{
                return _;
            }
        });
    }
    if(content.includes('>')){
        content=content.replace(
            // the non start of message reg should be the same except no start of input char should be included
            isStartOfMessage?
                /((?:\n|\r|^)[ \t]*\\*)>/g:
                /((?:\n|\r)[ \t]*\\*)>/g,
            (_,space)=>`${space}\\>`);
    }
    if(options?.removeNewLines){
        content=content.replace(/[\n\r]/g,'');
    }
    return content;
}

export const escapeConvoMessageContent=escapeConvo;

export const spreadConvoArgs=(args:Record<string,any>,format?:boolean):string=>{
    const json=JSON.stringify(args,null,format?4:undefined);
    return json.substring(1,json.length-1);
}

export const defaultConvoPrintFunction:ConvoPrintFunction=(...args:any[]):any=>{
    console.log(...args);
    return args[args.length-1];
}

export const collapseConvoPipes=(statement:ConvoStatement):number=>{
    const params=statement.params;
    if(!params){
        return 0;
    }
    delete statement._hasPipes;
    let count=0;
    for(let i=0;i<params.length;i++){
        const s=params[i];
        if(!s?._pipe){
            continue;
        }
        count++;

        const dest=params[i-1];
        const src=params[i+1];

        if(i===0 || i===params.length-1 || !dest || !src){// discard - pipes need a target and source
            params.splice(i,1);
            i--;
            continue;
        }

        if(dest.fn===convoPipeFnName){
            if(!dest.params){
                dest.params=[];
            }
            dest.params.unshift(src);
            params.splice(i,2);
        }else{

            const pipeCall:ConvoStatement={
                s:dest.s,
                e:dest.e,
                fn:convoPipeFnName,
                params:[src,dest]
            }

            params.splice(i-1,3,pipeCall);
        }
        i--;

    }

    return count;
}

export const convoDescriptionToCommentOut=(description:string,tab='',out:string[])=>{
    const lines=description.split('\n');
    for(let i=0;i<lines.length;i++){
        const line=lines[i];
        out.push(`${i?'\n':''}${tab}# ${line}`);
    }
}
export const convoDescriptionToComment=(description:string,tab=''):string=>{
    const out:string[]=[];
    convoDescriptionToCommentOut(description,tab,out);
    return out.join('\n');
}

export const convoStringToCommentOut=(str:string,tab='',out:string[])=>{
    const lines=str.split('\n');
    for(let i=0;i<lines.length;i++){
        const line=lines[i];
        out.push(`${tab}// ${line}`);
    }
}
export const convoStringToComment=(str:string,tab=''):string=>{
    const out:string[]=[];
    convoStringToCommentOut(str,tab,out);
    return out.join('\n');
}


const nameReg=/^[a-z_]\w{,254}$/
const typeNameReg=/^[A-Z]\w{,254}$/
export const isValidConvoVarName=(name:string):boolean=>{
    return nameReg.test(name);
}
export const isValidConvoFunctionName=(name:string):boolean=>{
    return nameReg.test(name);
}
export const isValidConvoTypeName=(typeName:string):boolean=>{
    return typeNameReg.test(typeName);
}
export const validateConvoVarName=(name:string):void=>{
    if(nameReg.test(name)){
        throw new ConvoError(
            'invalid-variable-name',
            undefined,
            `${name} is an invalid Convo variable name. Variable names must start with a lower case letter followed by 0 to 254 more word characters`
        );
    }
}
export const validateConvoFunctionName=(name:string):void=>{
    if(nameReg.test(name)){
        throw new ConvoError(
            'invalid-function-name',
            undefined,
            `${name} is an invalid Convo function name. Function names must start with a lower case letter followed by 0 to 254 more word characters`
        );
    }
}
export const validateConvoTypeName=(name:string):void=>{
    if(nameReg.test(name)){
        throw new ConvoError(
            'invalid-type-name',
            undefined,
            `${name} is an invalid Convo type name. Type names must start with an upper case letter followed by 0 to 254 more word characters`
        );
    }
}

export const convoUsageTokensToString=(usage:Partial<ConvoTokenUsage>):string=>{
    return `${usage.inputTokens??0} / ${usage.outputTokens??0}${usage.tokenPrice?' / $'+usage.tokenPrice:''}`;
}

/**
 * Formats cache token usage as `{readCount} / {writeCount}`. Undefined is returned if no tokens
 * were read from or written to the cache.
 */
export const convoUsageCacheTokensToString=(usage:Partial<ConvoTokenUsage>):string|undefined=>{
    if(!usage.cacheReadTokens && !usage.cacheWriteTokens){
        return undefined;
    }
    return `${usage.cacheReadTokens??0} / ${usage.cacheWriteTokens??0}`;
}

/**
 * Parses a value formatted by `convoUsageCacheTokensToString`
 */
export const parseConvoCacheUsageTokens=(str:string):Pick<ConvoTokenUsage,'cacheReadTokens'|'cacheWriteTokens'>=>{
    const parts=str.split('/');
    return {
        cacheReadTokens:Number(parts[0])||0,
        cacheWriteTokens:Number(parts[1])||0,
    }
}

export const convoPartialUsageTokensToUsage=(usage:Partial<ConvoTokenUsage>):ConvoTokenUsage=>{
    return {
        inputTokens:usage.inputTokens??0,
        outputTokens:usage.outputTokens??0,
        tokenPrice:usage.tokenPrice??0,
        cacheReadTokens:usage.cacheReadTokens,
        cacheWriteTokens:usage.cacheWriteTokens,
    }
}

export const parseConvoUsageTokens=(str:string):ConvoTokenUsage=>{
    const parts=str.split('/');
    return {
        inputTokens:Number(parts[0])||0,
        outputTokens:Number(parts[1])||0,
        tokenPrice:Number(parts[2]?.replace('$',''))||0,
    }
}

export const addConvoUsageTokens=(to:Partial<ConvoTokenUsage>,from:Partial<ConvoTokenUsage>|string):void=>
{
    if(typeof from === 'string'){
        from=parseConvoUsageTokens(from);
    }
    if(to.inputTokens===undefined){
        if(from.inputTokens!==undefined){
            to.inputTokens=from.inputTokens;
        }
    }else{
        to.inputTokens+=from.inputTokens??0;
    }
    if(to.outputTokens===undefined){
        if(from.outputTokens!==undefined){
            to.outputTokens=from.outputTokens;
        }
    }else{
        to.outputTokens+=from.outputTokens??0;
    }
    if(to.tokenPrice===undefined){
        if(from.tokenPrice!==undefined){
            to.tokenPrice=from.tokenPrice;
        }
    }else{
        to.tokenPrice+=from.tokenPrice??0;
    }
    if(from.cacheReadTokens!==undefined){
        to.cacheReadTokens=(to.cacheReadTokens??0)+from.cacheReadTokens;
    }
    if(from.cacheWriteTokens!==undefined){
        to.cacheWriteTokens=(to.cacheWriteTokens??0)+from.cacheWriteTokens;
    }
}

export const createEmptyConvoTokenUsage=():ConvoTokenUsage=>({
    inputTokens:0,
    outputTokens:0,
    tokenPrice:0,
})

export const resetConvoUsageTokens=(usage:ConvoTokenUsage)=>{
    usage.inputTokens=0;
    usage.outputTokens=0;
    usage.tokenPrice=0;
    delete usage.cacheReadTokens;
    delete usage.cacheWriteTokens;
}
export const isConvoTokenUsageEmpty=(usage:ConvoTokenUsage):boolean=>{
    return (
        usage.inputTokens===0 &&
        usage.outputTokens===0 &&
        usage.tokenPrice===0 &&
        !usage.cacheReadTokens &&
        !usage.cacheWriteTokens
    );
}

/**
 * The token price used when the input or output token price of a model is unknown. This value is
 * set high to $150 per 1M tokens to avoid losing money.
 */
export const unknownConvoTokenPrice=150/1000000;
/**
 * Calculates token usage and price. `inputTokens` should include cache read and write tokens.
 * Cache tokens are priced using the cache prices of the model or the input price if undefined.
 */
export const calculateConvoTokenUsage=(
    model:string,
    models:ConvoModelInfo[],
    inputTokens=0,
    outputTokens=0,
    cacheReadTokens?:number,
    cacheWriteTokens?:number,
):ConvoTokenUsage=>{
    const info=models.find(m=>m.name===model)??models.find(m=>m.matchNameStart && model.startsWith(m.name));
    const inputPrice=info?.inputTokenPriceUsd??unknownConvoTokenPrice;
    const outputPrice=info?.outputTokenPriceUsd??unknownConvoTokenPrice;
    const read=cacheReadTokens??0;
    const write=cacheWriteTokens??0;
    return {
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        tokenPrice:(
            Math.max(0,inputTokens-read-write)*inputPrice+
            read*(info?.cacheReadTokenPriceUsd??inputPrice)+
            write*(info?.cacheWriteTokenPriceUsd??inputPrice)+
            outputTokens*outputPrice
        ),
    }
}

const jsonContentReg=/^\s*```\s*json.*?\n(.*)```\s*$/s;
export const isConvoJsonMessage=(content:string|null|undefined):boolean=>{
    if(!content){
        return false;
    }
    return jsonContentReg.test(content);
}

/**
 * Parses message content as json if the content is in a json markdown code block
 */
export const parseConvoJsonOrStringMessage=(content:string|null|undefined,returnJsonAsString=false):ParsedContentJsonOrString=>{
    if(!content){
        return {
            isJson:false,
            value:content,
        };
    }
    const jsonMatch=jsonContentReg.exec(content);
    if(jsonMatch){
        if(returnJsonAsString){
            return {
                isJson:true,
                value:(jsonMatch[1]??'').trim(),
            }
        }else{
            return {
                isJson:true,
                value:parseJson5(jsonMatch[1]??''),
            }
        }
    }else{
        return {
            isJson:false,
            value:content.trim(),
        }
    }
}

const jsonBlockReg=/(^|\n)```[^\n]*\n[ \t]*[\{\[]]/;
const blockEndReg=/\n[ \t]*```/
const formatNumberReg=/:\s*([\d.,\$]*[\d.])(\s*,?\s*[}\r\n])/g;
const notNumberChars=/[^\d.]/g
const bracketOpen=/\s*[\{\[]/

export const parseConvoJsonMessage=(json:string,expectArray?:boolean):any=>{
    let value:any;
    try{
        value=parseJson5(json);
    }catch(ex){

        json=json.replace(formatNumberReg,(_,number:string,end:string)=>':'+number.replace(notNumberChars,'')+end);
        let parsed=false;

        // search for json markdown block
        const match=jsonBlockReg.exec(json);
        if(match){
            json=json.substring(match.index+match[0].length-1);
            const endMatch=blockEndReg.exec(json);
            if(endMatch){
                json=json.substring(0,endMatch.index);
            }
            try{
                value=parseJson5(json);
                parsed=true;
            }catch{
                //
            }
        }



        if(!parsed){
            const lines=json.split('\n');
            lines: for(let i=0;i<lines.length;i++){
                const line=lines[i] as string;
                if(bracketOpen.test(line)){
                    for(let e=lines.length;e>i;e--){
                        try{
                            value=parseJson5(lines.slice(i,e).join('\n'));
                            break lines;
                        }catch{
                            //
                        }
                    }
                }
            }
        }
    }

    if(expectArray && !Array.isArray(value) && value && (typeof value === 'object')){
        for(const e in value){
            return value[e];
        }
    }

    return value;
}

const danglingReg=/[\r\n^](\s*>\s*user\s*)$/;

export const removeDanglingConvoUserMessage=(code:string):string=>{
    const dm=danglingReg.exec(code);
    if(!dm){
        return code;
    }
    return code.substring(0,code.length-(dm[1]??'').length).trim();
}

export const concatConvoCode=(a:string,b:string):string=>{
    const dm=danglingReg.exec(a);
    if(!dm){
        return a+b;
    }
    return a.substring(0,a.length-(dm[1]??'').length)+b;
}


export const concatConvoCodeAndAppendEmptyUserMessage=(a:string,b:string):string=>{
    const code=concatConvoCode(a,b);
    if(!danglingReg.test(code)){
        return code+'\n\n> user\n';
    }else{
        return code;
    }
}

export const isConvoMessageIncludedInTask=(msg:ConvoMessage,task:string):boolean=>{
    const msgTask=getConvoTag(msg.tags,convoTags.task)?.value??defaultConvoTask;
    return msgTask===task;

}

export const parseConvoMessageTemplate=(msg:ConvoMessage,template:string):ConvoMessageTemplate=>{
    const match=/^(\w+)\s*([\w.]+)?\s*(.*)/.exec(template);
    return match?{
        message:msg,
        name:match[1],
        watchPath:match[2],
        matchValue:match[3],
    }:{
        message:msg,
    }
}

export const getConvoStatementSource=(statement:ConvoStatement,code:string):string=>{
    return code.substring(statement.s,statement.e);
}

/**
 * If the value is empty, null or undefined true is returned, otherwise the Boolean
 * constructor is used to parse the value.
 */
export const parseConvoBooleanTag=(value:string|null|undefined)=>{
    if(!value){
        return true;
    }
    return parseBoolean(value);
}

export const getFlatConvoTagBoolean=(message:FlatConvoMessage|ConvoCompletionMessage|null|undefined,tagName:string)=>{
    if(!message?.tags || !(tagName in message.tags)){
        return false;
    }
    return parseConvoBooleanTag(message.tags[tagName]);
}

export const shouldDisableConvoAutoScroll=(messages:FlatConvoMessage[]):boolean=>{
    for(let i=messages.length-1;i>=0;i--){
        const m=messages[i];
        if(m && (m.content!==undefined || m.component!==undefined)){
            return getFlatConvoTagBoolean(m,convoTags.disableAutoScroll);
        }
    }
    return false;
}

const sortDocProps=(doc:ConvoDocumentReference)=>{
    const keys=Object.keys(doc);
    keys.sort();
    let i=keys.indexOf('id');
    if(i!==-1){
        keys.splice(i,1);
        keys.unshift('id');
    }
    i=keys.indexOf('content');
    if(i!==-1){
        keys.splice(i,1);
        keys.push('content');
    }
    const sorted:Record<string,any>={};
    for(const key of keys){
        if(key==='vector'){
            continue;
        }
        sorted[key]=(doc as any)[key];
    }
    return sorted as ConvoDocumentReference;
}

export const convoDocRefToTagValue=(doc:ConvoDocumentReference)=>{
    return JSON.stringify(sortDocProps(doc));
}

export const convoRagDocRefToMessage=(
    flat:FlatConvoConversation,
    docs:ConvoDocumentReference|null|undefined|(ConvoDocumentReference|null|undefined)[],
    role:string
):ConvoMessage|undefined=>{
    const ary=asArray(docs)?.filter(d=>d) as ConvoDocumentReference[]|null|undefined;
    if(!ary?.length){
        return undefined;
    }
    const msg:ConvoMessage={
        role,
        content:ary.map(d=>d?.content??'').join('\n\n'),
        tags:[],
        docRefs:deepClone(ary),
    }

    if(!msg.content){
        return undefined;
    }

    for(const doc of ary){
        msg.tags?.push({
            name:convoTags.docRef,
            value:convoDocRefToTagValue(doc),
        });
    }


    let template=flat.ragTemplate;
    if(!template && (flat.ragPrefix || flat.ragSuffix)){
        template=(
            (flat.ragPrefix?flat.ragPrefix+'\n\n':'')+
            convoRagTemplatePlaceholder+
            (flat.ragSuffix?'\n\n'+flat.ragSuffix:'')
        )
    }

    if(template){
        const i=template.indexOf(convoRagTemplatePlaceholder);
        if(i!==-1){
            msg.tags?.push({name:convoTags.ragContentRage,value:`${i} ${msg.content.length}`})
            msg.content=template.replace(convoRagTemplatePlaceholder,msg.content);
        }
    }

    if(!msg.tags?.length){
        delete msg.tags;
    }

    return msg;
}

export const escapeConvoTagValue=(value:string):string=>{
    return value.replace(/[\n\r\s]/g,' ');
}

export const convoMessageToStringSafe=(msg:ConvoMessage|null|undefined):string|undefined=>{
    if(!msg){
        return undefined;
    }
    try{
        return convoMessageToString(msg);
    }catch{
        return undefined;
    }
}

export const convoMessageToString=(msg:ConvoMessage):string=>{

    const ref=msg[convoMessageSourceReferenceKey];
    if(ref && msg.s!==undefined && msg.e!==undefined){
        return ref.source.substring(msg.s,msg.e);
    }

    if(msg.fn || msg.statement){
        throw new UnsupportedError(
            'convoMessageToString only supports text based messages without embedded statements'
        );
    }

    const out:string[]=[];

    if(msg.tags){
        for(const tag of msg.tags){
            out.push(`@${tag.name}${tag.value===undefined?'':' '+escapeConvoTagValue(tag.value)}`);
        }
    }

    out.push(`> ${msg.role??'user'}`);
    if(msg.content){
        out.push(escapeConvoMessageContent(msg.content,true));
    }

    return out.join('\n');
}

export const getLastCompletionMessage=(messages:FlatConvoMessage[]):FlatConvoMessage|undefined=>{
    for(let i=messages.length-1;i>=0;i--){
        const msg=messages[i];
        if(!msg || msg.role==='function' || msg.role===convoRoles.system){
            continue;
        }
        return msg;
    }
    return undefined;
}

export const isConvoThreadFilterMatch=(filter:ConvoThreadFilter,tid:string|undefined|null):boolean=>{
    if((filter.excludeNonThreaded && !tid) || filter.excludeThreads?.includes(tid??'')){
        return false;
    }

    if(filter.includeNonThreaded && !tid){
        return true;
    }else if(filter.includeThreads){
        return filter.includeThreads.includes(tid??'');
    }else{
        return true;
    }
}


export const mergeConvoOptions=(source:ConversationOptions|null|undefined,...overrides:(ConversationOptions|null|undefined)[]):ConversationOptions=>{
    if(!overrides?.length){
        return source??{};
    }

    let merge=source??{};

    for(const override of overrides){
        if(!override){
            continue;
        }
        const source=merge;
        merge={
            ...source,
            ...dupDeleteUndefined(override),
        }

        if(source.onComponentMessages && override.onComponentMessages){
            merge.onComponentMessages=[
                ...asArray(source.onComponentMessages),
                ...asArray(override.onComponentMessages)
            ]
        }

        if(source.define && override.define){
            merge.define=[
                ...source.define,
                ...override.define,
            ]
        }
    }

    return merge;
}

export const getLastConvoMessageWithRole=<T extends ConvoMessage|FlatConvoMessage>(messages:T[]|undefined|null,role:string):T|undefined=>{
    if(!messages){
        return undefined;
    }
    for(let i=messages.length-1;i>=0;i--){
        const msg=messages[i];
        if(msg?.role===role){
            return msg;
        }
    }
    return undefined;
}

export const getLastNonCalledConvoFlatMessage=(messages:FlatConvoMessage[]):FlatConvoMessage|undefined=>{
    for(let i=messages.length-1;i>=0;i--){
        const msg=messages[i];
        if(msg && !msg.called && msg.role!==convoRoles.system){
            return msg;
        }
    }
    return undefined;
}

export const getLastConvoContentMessage=(messages:FlatConvoMessage[],startIndex=messages.length-1,allowSystem=false):FlatConvoMessage|undefined=>{
    for(let i=startIndex;i>=0;i--){
        const msg=messages[i];
        if(msg && !msg.called && msg.content!==undefined && (allowSystem || (msg.role!==convoRoles.system))){
            return msg;
        }
    }
    return undefined;
}

export const getLastCalledConvoMessage=(messages:ConvoMessage[],startIndex=messages.length-1):ConvoMessage|undefined=>{
    for(let i=startIndex;i>=0;i--){
        const msg=messages[i];
        if(msg && msg.fn?.call){
            return msg;
        }
    }
    return undefined;
}

export interface CreateTextConvoCompletionMessageOptions
{
    flat:FlatConvoConversationBase;
    role:string;
    content:string|null|undefined;
    model:string;
    models?:ConvoModelInfo[];
    inputTokens?:number;
    outputTokens?:number;
    tokenPrice?:number;
    cacheReadTokens?:number;
    cacheWriteTokens?:number;
    tags?:Record<string,string|undefined>;
    defaults?:ConvoCompletionMessage;
    streamingId?:string;
}
export const createTextConvoCompletionMessage=({
    flat,
    role,
    content,
    model,
    models,
    inputTokens,
    outputTokens,
    tokenPrice,
    cacheReadTokens,
    cacheWriteTokens,
    defaults,
    tags,
    streamingId,
}:CreateTextConvoCompletionMessageOptions):ConvoCompletionMessage=>{
    const lastContentMessage=getLastConvoContentMessage(flat.messages);
    const jsonMode=lastContentMessage?.responseFormat==='json';

    return {
        role:role,
        content:content??undefined,
        format:jsonMode?'json':undefined,
        formatTypeName:jsonMode?lastContentMessage?.responseFormatTypeName:undefined,
        formatIsArray:jsonMode?lastContentMessage?.responseFormatIsArray:undefined,
        assignTo:lastContentMessage?.responseAssignTo,
        endpoint:flat.responseEndpoint,
        model,
        streamingId,
        tags,
        ...((models && tokenPrice===undefined)?calculateConvoTokenUsage(
            model,
            models,
            inputTokens,
            outputTokens,
            cacheReadTokens,
            cacheWriteTokens,
        ):{
            inputTokens,
            outputTokens,
            tokenPrice,
            cacheReadTokens,
            cacheWriteTokens,
        }),
        ...(defaults && dupDeleteUndefined(defaults))
    }
}


export interface CreateFunctionCallConvoCompletionMessageOptions
{
    flat:FlatConvoConversationBase;
    model:string;
    toolId?:string;
    callFn:string;
    callParams:Record<string,any>|undefined;
    models?:ConvoModelInfo[];
    inputTokens?:number;
    outputTokens?:number;
    tokenPrice?:number;
    cacheReadTokens?:number;
    cacheWriteTokens?:number;
    defaults?:ConvoCompletionMessage;
    streamingId?:string;
}
export const createFunctionCallConvoCompletionMessage=({
    flat,
    model,
    toolId,
    callFn,
    callParams,
    models,
    inputTokens,
    outputTokens,
    tokenPrice,
    cacheReadTokens,
    cacheWriteTokens,
    defaults,
    streamingId,
}:CreateFunctionCallConvoCompletionMessageOptions):ConvoCompletionMessage=>{
    return {
        callFn,
        callParams:callParams??[],
        tags:toolId?{toolId}:undefined,
        endpoint:flat.responseEndpoint,
        model,
        streamingId,
        ...((models && tokenPrice===undefined)?
            calculateConvoTokenUsage(
                model,
                models,
                inputTokens,
                outputTokens,
                cacheReadTokens,
                cacheWriteTokens
            )
        :
            {
                inputTokens,
                outputTokens,
                tokenPrice,
                cacheReadTokens,
                cacheWriteTokens
            }
        ),
        ...(defaults && dupDeleteUndefined(defaults))
    };
}

export const getSerializableFlatConvoConversation=(flat:FlatConvoConversation|FlatConvoConversationBase,includeMetadata?:boolean):FlatConvoConversationBase=>{
    const flatBase=includeMetadata?{...flat}:flatConvoConversationToBase(flat);
    if(includeMetadata){
        for(const e in flatBase){
            const value=(flatBase as any)[e];
            if(isClassInstanceObject(value)){
                delete (flatBase as any)[e];
            }
        }
    }

    const messages=[...flatBase.messages];
    flatBase.messages=messages;

    for(let i=0;i<messages.length;i++){
        let msg=messages[i];
        if(!msg){continue}

        let updated=false

        if(msg.fnParams){
            if(!updated){
                msg={...msg};
                updated=true;
            }
            msg._fnParams=zodTypeToJsonScheme(msg.fnParams as ZodObject<any>);
            delete msg.fnParams;
        }

        if(updated){
            messages[i]=msg;
        }


    }
    return flatBase;
}

export const flatConvoConversationToBase=(flat:FlatConvoConversation|FlatConvoConversationBase):FlatConvoConversationBase=>{

    return {
        messages:flat.messages,
        capabilities:flat.capabilities,
        ragMode:flat.ragMode,
        ragPrefix:flat.ragPrefix,
        ragSuffix:flat.ragSuffix,
        ragTemplate:flat.ragTemplate,
        toolChoice:flat.toolChoice,
        responseModel:flat.responseModel,
        enableStreaming:flat.enableStreaming,
        responseEndpoint:flat.responseEndpoint,
        userId:flat.userId,
        apiKey:flat.apiKey,
        model:flat.model,
        currentNodeId:flat.currentNodeId,
        nodeStepIndex:flat.nodeStepIndex,
        nodeDepth:flat.nodeDepth,
        isStartOfGoto:flat.isStartOfGoto,
        nodeBehavior:flat.nodeBehavior,
    }
}

export interface NormalizedFlatMessageListOptions
{
    /**
     * Disables all processing of messages
     */
    disableAll?:boolean;

    /**
     * If true rag messages will not be added to user message content
     */
    disableRag?:boolean;

    /**
     * If true all system messages should be merged into a single message
     */
    mergeSystemMessages?:boolean;
}

/**
 * Returns the full content of the message including prefix and suffix
 */
export const getFullFlatConvoMessageContent=(msg:FlatConvoMessage)=>{
    return `${msg.prefix?msg.prefix+'\n\n':''}${msg.content??''}${msg.suffix?'\n\n'+msg.suffix:''}`;
}

/**
 * Normalizes flat messages before sending to LLMs. This function is typically used by converter.
 */
export const getNormalizedFlatMessageList=(
    flat:FlatConvoConversationBase,
    options:NormalizedFlatMessageListOptions={}
):FlatConvoMessage[]=>{

    if(options?.disableAll){
        return flat.messages;
    }

    const messages=[...flat.messages];
    let firstSystemMessage:FlatConvoMessage|undefined;


    let lastContentMessage:FlatConvoMessage|undefined;
    let lastContentMessageI=0;

    const {
        disableRag,
        mergeSystemMessages
    }=options;

    for(let i=0;i<messages.length;i++){
        let msg=messages[i];
        if(!msg){continue}

        if(msg.modelContent){
            msg={...msg}
            messages[i]=msg;
            msg.content=msg.modelContent;
            delete msg.modelContent;
        }

        if(msg.prefix || msg.suffix){
            msg={...msg}
            messages[i]=msg;
            msg.content=getFullFlatConvoMessageContent(msg);
        }

        if(msg.role===convoRoles.rag){
            messages.splice(i,1);
            i--;

            if(!lastContentMessage?.content || disableRag){
                continue;
            }

            lastContentMessage={...lastContentMessage};
            messages[lastContentMessageI]=lastContentMessage;
            lastContentMessage.content+='\n\n'+(msg.content??'');
            continue;
        }

        if(msg.content!==undefined){
            lastContentMessage=msg;
            lastContentMessageI=i;
        }

        if(msg.role==='system'){
            if(!firstSystemMessage){
                firstSystemMessage=msg;
            }else if(mergeSystemMessages){
                if(firstSystemMessage.content===undefined){
                    firstSystemMessage.content='';
                }
                if(msg.content){
                    firstSystemMessage.content+='\n\n'+msg.content;
                }
                messages.splice(i,1);
                i--;
            }
        }

    }


    return messages;
}

export const formatConvoContentSpace=(content:string):string=>{
    return content.replace(spaceFormatReg,(_,a:string,b:string)=>`${a} ${b}`);
}

const spaceFormatReg=/(\w|\.|,|\?|!)[ \t]*\r?\n([a-zA-Z])/g;

/**
 * Converts the flat conversation to a string for display purposes. This function does not
 * preserve all of the information of the conversation and should not be used for purposes
 * outside of logging and display. For example all code in define, do and function bodies are
 * lost and not part of the output of this function.
 */
export const getFlattenConversationDisplayString=(flat:FlatConvoConversation,includeConsoleHeaderFooter=false):string=>{
    const out:string[]=[];

    if(includeConsoleHeaderFooter){
        out.push('Flat Conversation\n------------\n');
    }
    for(const msg of flat.messages){
        if(msg.tags){
            for(const e in msg.tags){
                const v=msg.tags[e];
                out.push(`@${e}${v?' '+v:''}\n`)
            }
        }
        out.push(`>${msg.called?' call':''} ${msg.fn?`${msg.fn.name}()`:msg.role}\n`);
        if(msg.content){
            out.push(msg.content)
            out.push('\n\n');
        }
    }
    if(includeConsoleHeaderFooter){
        out.push('------------\n');
    }

    return out.join('');
}

export interface ConversationSuggestions
{
    title?:string;
    suggestions:string[];
    messages:FlatConvoMessage[];
}

export const getLastConvoSuggestions=(messages:FlatConvoMessage[]):ConversationSuggestions|undefined=>{
    const sug:FlatConvoMessage[]=[];
    let title:string|undefined;
    for(let i=messages.length-1;i>=0;i--){
        const msg=messages[i];
        if(!msg){
            continue;
        }

        if(msg.isSuggestion){
            sug.unshift(msg);
            const t=msg.tags?.[convoTags.suggestionTitle];
            if(t){
                title=t;
            }
        }else if(sug.length){
            break;
        }
    }

    if(!sug.length){
        return undefined;
    }

    return {
        messages:sug,
        suggestions:sug.map(s=>s.content??''),
        title,
    }
}

export const evalConvoTransformCondition=(transformContent:string,condition:string|null|undefined)=>{
    if(!condition?.trim()){
        return true;
    }
    try{
        const parts=condition.trim().split(' ').filter(v=>v);
        const not=parts[0]==='!';
        if(not){
            parts.shift();
        }
        const obj=JSON.parse(transformContent);
        const v=getValueByPath(obj,parts[0]??'');
        let cond:boolean;
        if(parts.length<2){
            cond=v?true:false;
        }else{
            cond=(v+'')===(parts[1]+'');
        }
        return not?!cond:cond;
    }catch{
        return false;
    }
}

export const getConvoDebugLabelComment=(label:string)=>{
    label=label.replace(/[\s\n\r]+/g,' ');
    const pad='///////////////////';
    const l=label.length+2;
    const gap='/'.repeat(l);
    return `  ${pad}${gap}${pad}\n ${pad} ${label} ${pad}\n${pad}${gap}${pad}`
}

export const isConvoModelAliasMatch=(name:string,alias:ConvoModelAlias):boolean=>{
    if(alias.name && starStringTestCached(alias,alias.name,name)){
        return true;
    }

    if(alias.pattern){
        const reg=parseRegexCached(alias,alias.pattern,alias.patternFlags);
        if(reg.test(name)){
            return true;
        }
    }

    return false;
}

export const insertSystemMessageIntoFlatConvo=(msg:string,flat:FlatConvoConversation)=>{
    const flatMsg:FlatConvoMessage={
        role:'system',
        isSystem:true,
        content:msg,
    }
    for(let i=0;i<flat.messages.length;i++){
        const m=flat.messages[i];
        if(m?.role==='system'){
            flat.messages.splice(i+1,0,flatMsg);
            return;
        }
    }
    flat.messages.unshift(flatMsg);
}


const serviceModelCache:Record<string,ConvoModelInfo[]>={};
export const getConvoCompletionServiceModelsAsync=async (service:ConvoCompletionService<any,any>,disableCache=service.disableModelInfoCaching):Promise<ConvoModelInfo[]>=>{
    const cached=disableCache?undefined:serviceModelCache[service.serviceId];
    if(cached){
        return cached;
    }
    if(!service.getModelsAsync){
        return [];
    }

    const models=(await service.getModelsAsync())??[];
    if(!disableCache){
        serviceModelCache[service.serviceId]=models;
    }
    return models;
}

const modeFindReg=/(^| |\t)(replaceForModel|replace|append|prepend|prefix|suffix|respond)($| |\t)/;
export const getConvoMessageModificationAction=(str:string):ConvoMessageModificationAction|undefined=>{
    return modeFindReg.exec(str)?.[2] as any;
}

/**
 * Appends a value to the prefix of a flat conversation message.
 * If a prefix already exists, the new value is concatenated with optional separation.
 *
 * @param msg - The flat conversation message to modify
 * @param value - The string value to append to the prefix
 * @param sep - Whether to add separator (double newlines) between existing and new content
 */
export const appendFlatConvoMessagePrefix=(msg:FlatConvoMessage,value:string,sep=true)=>{
    if(msg.prefix){
        msg.prefix+=(sep?'\n\n':'')+value;
    }else{
        msg.prefix=value;
    }
}

/**
 * Appends a value to the suffix of a flat conversation message.
 * If a suffix already exists, the new value is concatenated with optional separation.
 *
 * @param msg - The flat conversation message to modify
 * @param value - The string value to append to the suffix
 * @param sep - Whether to add separator (double newlines) between existing and new content
 */
export const appendFlatConvoMessageSuffix=(msg:FlatConvoMessage,value:string,sep=true)=>{
    if(msg.suffix){
        msg.suffix+=(sep?'\n\n':'')+value;
    }else{
        msg.suffix=value;
    }
}

/**
 * Converts a flat convo message to a completion message
 */
export const convertFlatConvoMessageToCompletionMessage=(msg:FlatConvoMessage):ConvoCompletionMessage=>({
    role:msg.role,
    content:msg.content,
    callFn:msg.called?.name,
    callParams:msg.calledParams,
    model:msg.responseModel,
    format:msg.responseFormat,
    endpoint:msg.responseEndpoint,
    formatTypeName:msg.responseFormatTypeName,
    assignTo:msg.responseAssignTo,
    tags:msg.tags?{...msg.tags}:undefined,
})

export const getConvoSystemMessage=(type:StandardConvoSystemMessage)=>{
    const content=convoSystemMessages[type];
    if(!content){
        throw new Error(`Invalid standard convo system message - ${type}`)
    }

    return `@${
        convoTags.stdSystem} ${type
    }\n@${
        convoTags.includeInTriggers
    }\n@${
        convoTags.disableModifiers
    }\n${content.trim()}`
}

const flatConvoMsgCachedJsonKey=Symbol('flatConvoMsgCachedJsonKey')
export const getFlatConvoMessageCachedJsonValue=(msg:FlatConvoMessage|null|undefined):any=>{
    return (msg as any)?.[flatConvoMsgCachedJsonKey];
}
export const setFlatConvoMessageCachedJsonValue=(msg:FlatConvoMessage|null|undefined,value:any):any=>{
    if(msg){
        (msg as any)[flatConvoMsgCachedJsonKey]=value;
    }
    return value;
}

const flatConvoMsgConditionKey=Symbol('flatConvoMsgConditionKey')
export const getFlatConvoMessageCondition=(msg:FlatConvoMessage|null|undefined):ConvoTag=>{
    return (msg as any)?.[flatConvoMsgConditionKey];
}
export const setFlatConvoMessageCondition=(msg:FlatConvoMessage|null|undefined,tag:ConvoTag):void=>{
    if(msg){
        (msg as any)[flatConvoMsgConditionKey]=tag;
    }
}

/**
 * Converts the messages into static convo lang with all expressions evaluated
 */
export const flatConvoMessagesToTextView=(messages:FlatConvoMessage[]|null|undefined):string=>{
    if(!messages){
        return '';
    }
    return messages.map(m=>{
        if(m.content===undefined){
            return null
        }
        let tagContent='';
        if(m.tags){
            for(const name in m.tags){
                const v=m.tags[name];
                tagContent+=`@${name}${v?` ${escapeConvoTagValue(v)}`:''}\n`
            }
        }
        return `${tagContent}> ${m.role}\n${m.content}`;
    }).filter(m=>m).join('\n\n')??''
}

export const getAssumedConvoCompletionValue=(completion:ConvoCompletion):any=>{
    if(completion.returnValues){
        return completion.returnValues[completion.returnValues.length-1];
    }else if(completion.message?.format==='json'){
        return parseConvoJsonMessage(completion.message.content??'',completion.message.formatIsArray);
    }else{
        return completion.message?.content;
    }
}

const slotReg=/\$\$(RAG|CHILD|CHILDREN|CONTENT|SLOT_(\w+))\$\$/g;
export const insertConvoContentIntoSlot=(content:string,template:string,slotName?:string):string=>{
    slotReg.lastIndex=0;
    return template.replace(slotReg,(_,_type:string,slot?:string)=>{
        if(slotName){
            return slot===slotName?escapeConvo(content):_;
        }else{
            return slot?_:escapeConvo(content);
        }
    })
}

const hasRoleReg=/(^|\n)\s*>/;
export const contentHasConvoRole=(content:string):boolean=>{
    return hasRoleReg.test(content);
}

export const defaultConvoImportServicePriority=0;

export const isConvoTypeArray=(value:any):boolean=>{
    return (
        Array.isArray(value) &&
        value.length &&
        value.every(v=>v?.[convoMetadataKey])
    )?true:false;
}

/**
 * Returns the first found reference to the given variable or function
 */
export const getConvoMessagesVarReference=(messages:ConvoMessage[],varName:string|string[]):ConvoStatement|undefined=>{
    varName=asArray(varName);
    for(const m of messages){
        const r=getConvoMessageVarReference(m,varName);
        if(r){
            return r;
        }
    }
    return undefined;
}

/**
 * Returns the first found reference to the given variable or function
 */
export const getConvoMessageVarReference=(msg:ConvoMessage,varName:string|string[]):ConvoStatement|undefined=>{
    varName=asArray(varName);
    if(msg.statement){
        return getConvoStatementVarReference(msg.statement,varName);
    }
    if(msg.fn?.body){
        for(const s of msg.fn.body){
            const r=getConvoStatementVarReference(s,varName);
            if(r){
                return r;
            }
        }
    }
    return undefined;
}

/**
 * Returns the first found reference to the given variable or function
 */
export const getConvoStatementVarReference=(s:ConvoStatement,varName:string|string[]):ConvoStatement|undefined=>{
    if(Array.isArray(varName)){
        for(const n of varName){
            const r=_getConvoStatementVarReference(s,n);
            if(r){
                return r;
            }
        }
        return undefined;
    }else{
        return _getConvoStatementVarReference(s,varName);
    }
}

const _getConvoStatementVarReference=(s:ConvoStatement,varName:string):ConvoStatement|undefined=>{
    if(s.ref===varName || s.fn===varName){
        return s;
    }
    if(s.params){
        for(const p of s.params){
            const r=getConvoStatementVarReference(p,varName);
            if(r){
                return r;
            }
        }
    }
    if(s.prompt?.messages){
        for(const m of s.prompt.messages){
            const r=getConvoMessageVarReference(m,varName);
            if(r){
                return r;
            }
        }
    }
    return undefined;
}

export const isConvoStringTemplateLiteralOptions=(value:any):value is ConvoStringTemplateLiteralOptions=>{
    return value?.[convoStringTemplateLiteralOptionsFlag]===true;
}

export const groupConvoMessages=(messages:ConvoMessage[],startIndex=0)=>{

    let group:ConvoMessage|undefined;
    const groups:ConvoMessage[]=[];

    for(let i=startIndex;i<messages.length;i++){
        const msg=messages[i];
        if(!msg){
            continue;
        }

        switch(msg.role){

            case convoRoles.group:
                groups.push(msg);
                group=msg;
                break;

            case convoRoles.groupEnd:
                groups.pop();
                group=groups[groups.length-1];
                break;

            default:
                if(group){
                    msg.group=group.group;
                    if(group.tags?.length){
                        const copy=deepClone(group.tags);
                        if(msg.tags?.length){
                            msg.tags=[...msg.tags,...copy];
                        }else{
                            msg.tags=copy;
                        }
                    }
                }else{
                    delete msg.group;
                }
                break;

        }
    }
}

export interface ConvoImportBase
{
    name:string;
    modifiers:string[];
    templateName?:string;
    role?:string;
    assign?:string;
    tag?:string;
}

export const parseBaseConvoImport=(name:string):ConvoImportBase=>{
    const modifiers=name.split(' ');

    let templateName:string|undefined;
    let tag:string|undefined;
    let role:string|undefined;
    let assign:string|undefined;
    name='';
    for(let i=0;i<modifiers.length;i++){
        const m=modifiers[i];
        if(m==='as'){
            modifiers.splice(i,2,`!assign:${modifiers[i+1]||'defaultImportAssignment'}`);
            i--;
        }else if(m?.startsWith('!')){
            modifiers[i]=m.substring(1);
            if(m.startsWith('!template:')){
                templateName=m.substring(10);
            }else if(m.startsWith('!tag:')){
                tag=m.substring(5);
                if(!modifiers.includes('!merge')){
                    modifiers.push('!merge');
                }
            }else if(m.startsWith('!file:') || m==='!file'){
                tag='FILE_CONTENT';
                if(!modifiers.includes('!merge')){
                    modifiers.push('!merge');
                }
            }else if(m.startsWith('!role:')){
                role=m.substring(6);
            }else if(m.startsWith('!assign:')){
                assign=m.substring(8);
            }
        }else{
            name=m??'';
            modifiers.splice(i,1);
            i--;
        }

    }

    // extern implicitly enables tools
    if(modifiers.includes(convoImportModifiers.extern) && !modifiers.includes(convoImportModifiers.tools)){
        modifiers.push(convoImportModifiers.tools);
    }

    // docs implicitly enables the file modifier when no tag is defined
    if(!tag && modifiers.some(m=>m==='docs' || m.startsWith('docs:'))){
        tag='FILE_CONTENT';
        if(!modifiers.includes(convoImportModifiers.merge)){
            modifiers.push(convoImportModifiers.merge);
        }
    }

    return {name,modifiers,templateName,role,assign,tag}
}

/**
 * Returns the key used to track the modifiers of an import statement. All modifiers and their
 * values are included, sorted alphabetically with duplicates removed and keep their (!) prefix.
 * Modifiers added implicitly, such as the merge modifier added by the file modifier, are not
 * included. The key of an import is the import name followed by the modifier key.
 * @example getConvoImportModifierKey('@/src/common-lib.ts !tag:COMMON !file !file') // '!file !tag:COMMON'
 */
export const getConvoImportModifierKey=(statement:string):string=>{
    const parts=statement.split(' ');
    const modifiers:string[]=[];
    for(let i=0;i<parts.length;i++){
        const part=parts[i]??'';
        if(part==='as'){
            modifiers.push(`!assign:${parts[i+1]||'defaultImportAssignment'}`);
            i++;
        }else if(part.startsWith('!')){
            modifiers.push(part);
        }
    }
    return [...new Set(modifiers)].sort().join(' ');
}

/**
 * A filter created by the `!exclude` or `!include` import modifiers
 */
export interface ConvoImportFilter
{
    /**
     * If true matching files are included, otherwise matching files are excluded
     */
    include:boolean;
    reg:RegExp;
}

/**
 * Converts a filter pattern to a regex. Patterns starting with a slash are regular expressions
 * with optional trailing flags, all other patterns are star patterns.
 */
const parseConvoImportFilterPattern=(pattern:string):RegExp=>{
    if(!pattern.startsWith('/')){
        return starStringToRegex(pattern);
    }
    const end=pattern.lastIndexOf('/');
    return (end>0?
        new RegExp(pattern.substring(1,end),pattern.substring(end+1).replace(/[gy]/g,''))
    :
        new RegExp(pattern.substring(1))
    );
}

/**
 * Returns the `!exclude` and `!include` filters of an import in the order they are defined
 */
export const getConvoImportFilters=(modifiers:string[]):ConvoImportFilter[]=>{
    const filters:ConvoImportFilter[]=[];
    for(const m of modifiers){
        const i=m.indexOf(':');
        if(i===-1){
            continue;
        }
        const type=m.substring(0,i);
        const pattern=m.substring(i+1);
        if(!pattern || (type!==convoImportModifiers.exclude && type!==convoImportModifiers.include)){
            continue;
        }
        filters.push({include:type===convoImportModifiers.include,reg:parseConvoImportFilterPattern(pattern)});
    }
    return filters;
}

/**
 * Returns true if the file name of the path passes the import filters. Files start included and
 * the last matching filter wins.
 */
export const isConvoImportPathIncluded=(path:string,filters:ConvoImportFilter[]):boolean=>{
    if(!filters.length){
        return true;
    }
    const fileName=path.split(/[\\/]/).pop()??path;
    let included=true;
    for(const f of filters){
        // filters matching the current state have no effect
        if(f.include!==included && f.reg.test(fileName)){
            included=f.include;
        }
    }
    return included;
}


export const defaultConvoImportDocsMaxChars=1500;

/**
 * Name of the tag inserted at the end of imported content that has been truncated
 */
export const convoFileTruncationTag='FILE_CONTENT_TRUNCATION';

const docsShebangReg=/^#![^\n]*(?:\n|$)/;
const docsPreambleReg=/^(?:[ \t]*\r?\n|[ \t]*#[^\n]*coding[:=][^\n]*(?:\r?\n|$)|[ \t]*(['"])use [\w ]+\1;?[ \t]*(?:\r?\n|$)|[ \t]*<\?xml[^\n]*\?>[ \t]*(?:\r?\n|$)|[ \t]*<!DOCTYPE[^>\n]*>[ \t]*(?:\r?\n|$))*/i;
const docsRegs:RegExp[]=[
    /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/,// front matter
    /^[ \t]*\/\*[\s\S]*?\*\//,// block comments - js, ts, c, java, go, rust, css
    /^[ \t]*<!--[\s\S]*?-->/,// html, xml, markdown comments
    /^[ \t]*[rRuUbB]?("""|''')[\s\S]*?\1/,// python docstrings
    /^(?:[ \t]*\/\/[^\n]*(?:\r?\n|$))+/,// line comments - js, ts, c, java, go, rust
    /^(?:[ \t]*--[^\n]*(?:\r?\n|$))+/,// line comments - sql, lua, haskell
];
const docsHashReg=/^(?:[ \t]*#[^\n]*(?:\r?\n|$))+/;
const docsMarkdownExtReg=/\.(md|mdx|markdown)$/i;
const docsNonSpaceReg=/\S/;

export interface ConvoDocsExtractionResult
{
    content:string;
    /**
     * True if not all of the content was returned
     */
    truncated:boolean;
}

/**
 * Extracts the first documentation comment or front matter of a file. Shebangs and preamble lines
 * such as encoding lines and "use strict" directives are kept but skipped when searching for
 * documentation. If no documentation is found the content is cut at the last line break before
 * maxChars.
 */
export const extractConvoDocs=(content:string,maxChars=defaultConvoImportDocsMaxChars,fileName?:string):ConvoDocsExtractionResult=>{
    const shebang=docsShebangReg.exec(content)?.[0]??'';
    const preamble=docsPreambleReg.exec(content.substring(shebang.length))?.[0]??'';
    const start=shebang.length+preamble.length;
    const body=content.substring(start);

    let match:RegExpExecArray|null=null;
    for(const reg of docsRegs){
        match=reg.exec(body);
        if(match){
            break;
        }
    }
    if(!match && !(fileName && docsMarkdownExtReg.test(fileName))){
        match=docsHashReg.exec(body);
    }

    if(match){
        const end=start+match[0].length;
        return {
            content:content.substring(0,end).trimEnd(),
            truncated:docsNonSpaceReg.test(content.substring(end)),
        };
    }

    if(content.length<=maxChars){
        return {content,truncated:false};
    }
    const lineEnd=content.lastIndexOf('\n',maxChars);
    return {
        content:content.substring(0,lineEnd>0?lineEnd:maxChars).trimEnd(),
        truncated:true,
    };
}

/**
 * Returns the max number of characters to import when the docs modifier is used. Undefined is
 * returned if the docs modifier is not present.
 */
export const getConvoImportDocsMaxChars=(convoImport:ConvoImportBase):number|undefined=>{
    const mod=convoImport.modifiers.find(m=>m==='docs' || m.startsWith('docs:'));
    if(!mod){
        return undefined;
    }
    const value=Number(mod.substring(5));
    return (mod.length>5 && isFinite(value) && value>0)?value:defaultConvoImportDocsMaxChars;
}

/**
 * Name of the tag used to wrap file lists created by the ls import modifier
 */
export const convoFileListTag='FILE_LIST';

/**
 * Name of the tag used to wrap file trees created by the tree import modifier
 */
export const convoFileTreeTag='FILE_TREE';

const getConvoImportListModifier=(convoImport:ConvoImportBase,name:string):string|undefined=>{
    return convoImport.modifiers.find(m=>m===name || m.startsWith(`${name}:`));
}

/**
 * Returns the ls modifier of an import or undefined if not present
 */
export const getConvoImportLsModifier=(convoImport:ConvoImportBase):string|undefined=>{
    return getConvoImportListModifier(convoImport,convoImportModifiers.ls);
}

/**
 * Returns the tree modifier of an import or undefined if not present
 */
export const getConvoImportTreeModifier=(convoImport:ConvoImportBase):string|undefined=>{
    return getConvoImportListModifier(convoImport,convoImportModifiers.tree);
}

/**
 * Returns the number of head characters defined by an ls or tree modifier. Undefined is returned
 * if the modifier does not define a head value.
 * @example getConvoImportListHeadChars('ls:200') // 200
 */
export const getConvoImportListHeadChars=(modifier:string|undefined):number|undefined=>{
    if(!modifier){
        return undefined;
    }
    const i=modifier.indexOf(':');
    if(i===-1){
        return undefined;
    }
    const value=Number(modifier.substring(i+1));
    return (isFinite(value) && value>0)?value:undefined;
}

export interface ConvoFileListItem
{
    path:string;
    size:number;
    /**
     * Content used to create the head column
     */
    content:string;
}

const fileListCsvQuoteReg=/[",\r\n]|^\s|\s$/;
const escapeConvoFileListCsvValue=(value:string,alwaysQuote=false):string=>(
    (alwaysQuote || fileListCsvQuoteReg.test(value))?
        `"${value.replace(/"/g,'""').replace(/\r?\n|\r/g,'\\n')}"`
    :
        value
);

/**
 * Creates an xml tag containing a CSV list of files with path and size columns. A head column is
 * included when headChars is defined. The tag name defaults to FILE_LIST.
 */
export const createConvoFileList=(items:ConvoFileListItem[],headChars?:number,tagName=convoFileListTag):string=>{
    const lines=[headChars?'path, size, head':'path, size'];
    for(const item of items){
        lines.push(`${
            escapeConvoFileListCsvValue(item.path)
        }, ${
            item.size
        }${
            headChars?`, ${escapeConvoFileListCsvValue(item.content.substring(0,headChars),true)}`:''
        }`);
    }
    return `<${tagName}>\n\`\`\` csv\n${lines.join('\n')}\n\`\`\`\n</${tagName}>`;
}

/**
 * Formats a size as b, kb or mb
 */
export const formatConvoFileSize=(size:number):string=>(
    size<1024?
        `${size}b`
    :size<1024*1024?
        `${Math.round(size/1024)}kb`
    :
        `${Math.round(size/1024/1024*10)/10}mb`
);

interface ConvoFileTreeNode
{
    children:Record<string,ConvoFileTreeNode>;
    item?:ConvoFileListItem;
}

const escapeConvoFileTreeHead=(value:string):string=>value.replace(/\r/g,'\\r').replace(/\n/g,'\\n');

/**
 * Creates an xml tag containing files displayed as a tree similar to the unix tree command. The
 * tree is rooted at the longest common directory of the files. When headChars is defined the head
 * of each file is displayed after its size. The tag name defaults to FILE_TREE.
 */
export const createConvoFileTree=(items:ConvoFileListItem[],headChars?:number,tagName=convoFileTreeTag):string=>{
    let prefix:string[]|undefined;
    for(const item of items){
        const dir=item.path.split('/').slice(0,-1);
        if(!prefix){
            prefix=dir;
            continue;
        }
        let i=0;
        while(i<prefix.length && i<dir.length && prefix[i]===dir[i]){
            i++;
        }
        prefix=prefix.slice(0,i);
    }
    prefix??=[];

    const root:ConvoFileTreeNode={children:{}};
    for(const item of items){
        let node=root;
        for(const name of item.path.split('/').slice(prefix.length)){
            node=node.children[name]??(node.children[name]={children:{}});
        }
        node.item=item;
    }

    const rootPath=prefix.join('/');
    const lines=[!prefix.length?'.':(rootPath==='@' || rootPath==='')?`${rootPath}/`:rootPath];
    let dirCount=0;
    let fileCount=0;
    const write=(node:ConvoFileTreeNode,indent:string)=>{
        const names=Object.keys(node.children).sort((a,b)=>a.localeCompare(b));
        for(let i=0;i<names.length;i++){
            const name=names[i]??'';
            const child=node.children[name];
            if(!child){
                continue;
            }
            const last=i===names.length-1;
            const branch=`${indent}${last?'+-- ':'|-- '}${name}`;
            if(child.item){
                fileCount++;
                lines.push(`${branch} (${formatConvoFileSize(child.item.size)})${
                    headChars?`: ${escapeConvoFileTreeHead(child.item.content.substring(0,headChars))}`:''
                }`);
            }else{
                dirCount++;
                lines.push(branch);
            }
            write(child,indent+(last?'    ':'|   '));
        }
    }
    write(root,'');

    lines.push('',`${dirCount} ${dirCount===1?'directory':'directories'}, ${fileCount} ${fileCount===1?'file':'files'}`);

    return `<${tagName}>\n\`\`\` txt\n${lines.join('\n')}\n\`\`\`\n</${tagName}>`;
}

export interface ConvoImportContentResult
{
    content:string;
    hasRanges:boolean;
    truncated:boolean;
}

/**
 * Applies range and docs modifiers to imported content. Ranges are applied first then docs are
 * extracted from each range. Docs are only applied to tagged imports.
 */
export const applyConvoImportRangeAndDocs=(content:string,convoImport:ConvoImportBase,fileName?:string):ConvoImportContentResult=>{
    const hasRanges=convoImport.modifiers.some(m=>m.startsWith('range:'));
    const maxChars=convoImport.tag?getConvoImportDocsMaxChars(convoImport):undefined;
    let truncated=false;
    const extract=maxChars===undefined?undefined:(value:string)=>{
        const r=extractConvoDocs(value,maxChars,fileName);
        if(r.truncated){
            truncated=true;
        }
        return r.content;
    };
    if(hasRanges){
        content=applyConvoImportRange(content,convoImport,extract);
    }else if(extract){
        content=extract(content);
    }
    return {content,hasRanges,truncated};
}

/**
 * Applies range modifiers to content. If raw is true range content is joined without being
 * wrapped in FILE_CONTENT_RANGE tags.
 */
export const applyConvoImportRange=(content:string,convoImport:ConvoImportBase,transformRange?:(rangeContent:string)=>string,raw?:boolean):string=>{
    const ranges=convoImport.modifiers.filter(m=>m.startsWith('range:'));
    if(!ranges.length){
        return content;
    }

    const lines=content.split('\n');
    return ranges.map(r=>{
        const [_,start,end]=r.split(/[:/-]/);
        if(!start){
            return `<INVALID_FILE_CONTENT_RANGE start="${escapeHtml(start??'')}" end="${escapeHtml(end??'')}"/>`;
        }
        let s=Number(start);
        let e=end?Number(end):lines.length;
        if(!isFinite(s) || !isFinite(e)){
            `<INVALID_FILE_CONTENT_RANGE start="${escapeHtml(start??'')}" end="${escapeHtml(end??'')}"/>`;
        }
        if(s>e){
            const tmp=s;
            s=e;
            e=tmp;
        }
        const rangeContent=lines.slice(s-1,e).join('\n');
        if(raw){
            return transformRange?transformRange(rangeContent):rangeContent;
        }
        return `<FILE_CONTENT_RANGE start-line="${s}" end-line="${e}" file-line-count="${lines.length}">\n${transformRange?transformRange(rangeContent):rangeContent}\n</FILE_CONTENT_RANGE>`
    }).join('\n');
}
export const applyConvoImportTag=(content:string,convoImport:ConvoImportBase,path?:string,gitStatus?:ConvoGitFileStatus,hasRanges?:boolean,truncated?:boolean)=>{
    const tag=convoImport.tag;
    if(!tag){
        return content;
    }
    const close=`</${tag}>`;
    let comment='';
    let closingEscape:string|undefined;
    if(content.includes(close)){
        const split=content.split(close);
        closingEscape=`((CLOSE_TAG[${tag}]))`;
        content=split.join(closingEscape);
        const count=split.length-1;
        const m=count>1;
        comment+=(
            `The contents of this XML tag contain ${
                count
            } ${
                m?'instances':'instance'
            } of its own closing tag. The ${
                m?'instances':'instance'
            } have be replaced with ${
                closingEscape
            }`
        )
    }
    return (
        `<${tag} name="${
            escapeHtml(path?getFileName(path):convoImport.name)
        }"${path?` path="${escapeHtml(path)}"`:''}${
            hasRanges?' showing-ranges':''
        }${
            truncated?' truncated':''
        }${
            gitStatus?(
                (gitStatus.isDirty?` dirty`:'')+
                (gitStatus.fileHash?` file-hash="${escapeHtml(gitStatus.fileHash)}"`:'')+
                (gitStatus.lastCommit?` last-commit="${escapeHtml(gitStatus.lastCommit)}"`:'')
            ):''
        }${
            comment?` comment="${comment}"`:''
        }${closingEscape?` closing-escape="${closingEscape}"`:''}>\n${
            content
        }${truncated?`\n\n<${convoFileTruncationTag}/>`:''}\n${close}`
    )
}

export const convoTranscriptionRequestToSupportRequest=(request:ConvoTranscriptionRequest):ConvoTranscriptionSupportRequest=>{
    return {
        model:request.model,
        provider:request.provider,
        audioType:request.audio.type,
        audioSize:0,//request.audio.length,
        labelSpeakers:request.labelSpeakers,
        includeSegments:request.includeSegments,
        speakerRefsCount:request.speakerRefs?.length,
    }
}


export const logConvoMessages=(messages:ConvoMessage[],maxContentLength=500)=>{
    for(const msg of messages){
        console.log(convoMessageToStringSafe(msg)?.substring(0,maxContentLength)??`> ${msg.role}\n[[Unable to get message content]]`);
    }
}
export const logFlatConvoMessages=(messages:(FlatConvoMessage|ConvoMessage|null|undefined)[],maxContentLength=500)=>{
    for(const msg of messages){
        if(!msg){
            console.log(msg===null?'null':'undefined')
            continue;
        }
        let tags='';
        if(msg.tags){
            if(Array.isArray(msg.tags)){
                tags=msg.tags.map(t=>`@${t.name} ${t.value??''}`).join('\n');
            }else{
                for(const e in msg.tags){
                    tags+=`${tags?'\n':''}@${e} ${msg.tags[e]??''}`
                }
            }
        }
        console.log(`${tags?tags+'\n':''}> ${msg.role}\n${msg.content?.substring(0,maxContentLength)??'[[No message content]]'}`);
    }
}