import type { ConvoReasoningEffort } from "../convo-types.js";

export const convoAnthropicInputType='AnthropicInput';
export const convoAnthropicOutputType='AnthropicOutput';

/**
 * Reasoning format of Anthropic thinking and redacted thinking blocks
 */
export const convoAnthropicReasoningFormat='anthropic-thinking';

/**
 * Value of the `anthropic-version` header
 */
export const defaultAnthropicApiVersion='2023-06-01';

/**
 * Max output tokens used when max tokens is not defined. The Messages API requires max_tokens.
 * When thinking is enabled the thinking budget is added to the default.
 */
export const defaultAnthropicMaxTokens=8192;

/**
 * Minimum thinking budget allowed by the Messages API
 */
export const anthropicMinThinkingBudget=1024;

/**
 * Thinking budget tokens used for each reasoning effort
 */
export const anthropicThinkingBudgets:Record<ConvoReasoningEffort,number>={
    min:1024,
    minimal:1024,
    low:2048,
    md:8000,
    medium:8000,
    high:16000,
};

/**
 * Max number of cache breakpoints allowed per request
 */
export const anthropicMaxCacheBreakpoints=4;

/**
 * Price multiplier of cache writes relative to the input token price
 */
export const anthropicCacheWritePriceMultiplier=1.25;

/**
 * Price multiplier of cache reads relative to the input token price
 */
export const anthropicCacheReadPriceMultiplier=0.1;

/**
 * Image content types supported by the Messages API
 */
export const anthropicImageMediaTypes=['image/jpeg','image/png','image/gif','image/webp'];

export const allAnthropicServiceTiers=['auto','standard_only'] as const;
export type AnthropicServiceTier=typeof allAnthropicServiceTiers[number];
export const isAnthropicServiceTier=(value:any):value is AnthropicServiceTier=>allAnthropicServiceTiers.includes(value);

export type AnthropicRole='user'|'assistant';

export interface AnthropicCacheControl
{
    type:'ephemeral';
    ttl?:'5m'|'1h';
}

/**
 * Blocks that can define a cache breakpoint
 */
export interface AnthropicCacheable
{
    cache_control?:AnthropicCacheControl;
}

export interface AnthropicTextBlock extends AnthropicCacheable
{
    type:'text';
    text:string;
}

export type AnthropicImageSource={
    type:'base64';
    media_type:string;
    data:string;
}|{
    type:'url';
    url:string;
};

export interface AnthropicImageBlock extends AnthropicCacheable
{
    type:'image';
    source:AnthropicImageSource;
}

export interface AnthropicThinkingBlock
{
    type:'thinking';
    thinking:string;
    signature?:string;
}

export interface AnthropicRedactedThinkingBlock
{
    type:'redacted_thinking';
    data:string;
}

export interface AnthropicToolUseBlock extends AnthropicCacheable
{
    type:'tool_use';
    id:string;
    name:string;
    input:Record<string,any>;
}

export interface AnthropicToolResultBlock extends AnthropicCacheable
{
    type:'tool_result';
    tool_use_id:string;
    content:string;
    is_error?:boolean;
}

export type AnthropicContentBlock=(
    AnthropicTextBlock|
    AnthropicImageBlock|
    AnthropicThinkingBlock|
    AnthropicRedactedThinkingBlock|
    AnthropicToolUseBlock|
    AnthropicToolResultBlock
);

export interface AnthropicMessage
{
    role:AnthropicRole;
    content:AnthropicContentBlock[];
}

export interface AnthropicTool extends AnthropicCacheable
{
    name:string;
    description?:string;
    input_schema:Record<string,any>;
}

export type AnthropicToolChoice={
    type:'auto'|'any'|'none';
    disable_parallel_tool_use?:boolean;
}|{
    type:'tool';
    name:string;
    disable_parallel_tool_use?:boolean;
};

export interface AnthropicMessagesRequest
{
    model:string;
    max_tokens:number;
    messages:AnthropicMessage[];
    system?:AnthropicTextBlock[];
    tools?:AnthropicTool[];
    tool_choice?:AnthropicToolChoice;
    thinking?:{type:'enabled';budget_tokens:number};
    temperature?:number;
    top_p?:number;
    top_k?:number;
    stop_sequences?:string[];
    stream?:boolean;
    metadata?:{user_id?:string};
    service_tier?:AnthropicServiceTier;
}

export type AnthropicStopReason=(
    'end_turn'|
    'max_tokens'|
    'stop_sequence'|
    'tool_use'|
    'pause_turn'|
    'refusal'|
    'model_context_window_exceeded'
);

export interface AnthropicUsage
{
    input_tokens:number;
    output_tokens:number;
    cache_creation_input_tokens?:number|null;
    cache_read_input_tokens?:number|null;
}

export interface AnthropicMessagesResponse
{
    id:string;
    type:'message';
    role:'assistant';
    model:string;
    content:AnthropicContentBlock[];
    stop_reason:AnthropicStopReason|null;
    stop_sequence?:string|null;
    usage:AnthropicUsage;
}

export type AnthropicContentBlockDelta=(
    {type:'text_delta';text:string}|
    {type:'thinking_delta';thinking:string}|
    {type:'signature_delta';signature:string}|
    {type:'input_json_delta';partial_json:string}|
    {type:'citations_delta';citation:any}
);

export type AnthropicStreamEvent=(
    {type:'message_start';message:AnthropicMessagesResponse}|
    {type:'content_block_start';index:number;content_block:AnthropicContentBlock}|
    {type:'content_block_delta';index:number;delta:AnthropicContentBlockDelta}|
    {type:'content_block_stop';index:number}|
    {type:'message_delta';delta:{stop_reason?:AnthropicStopReason|null;stop_sequence?:string|null};usage?:Partial<AnthropicUsage>}|
    {type:'message_stop'}|
    {type:'ping'}|
    {type:'error';error:{type:string;message:string}}
);
