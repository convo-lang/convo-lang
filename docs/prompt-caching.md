# Prompt Caching

Convo-Lang has two separate caching features that are easy to confuse.

| | Provider prompt caching | Convo response cache |
|---|---|---|
| What is cached | The processed prefix of your prompt, stored by the provider | The full response, stored by Convo |
| Effect | Input tokens are cheaper and faster, the model still runs | The model is not called at all |
| Enabled by | Provider defaults (OpenAI), `enableCaching()`, `> cacheBreakpoint` | `@cache`, `__cache`, the `cache` conversation option |

Most of this guide covers provider prompt caching for OpenAI, Anthropic and Anthropic models used
through OpenRouter. The response cache is covered at the end.

> Figures such as minimum prompt sizes, cache lifetimes and discounts are provider details that
> were current when this was written. Providers change them often, so check the provider docs
> before relying on them.

## Quick start

### OpenAI

OpenAI caches automatically. There is nothing to enable. Put stable content first and keep it
identical between requests.

```convo
> define
__model='gpt-4.1'

> system
(Large, stable instructions and reference material. Keep this first and unchanged.)

> user
First question
```

### Anthropic

Call `enableCaching()` in a define block.

```convo
> define
__model='claude-sonnet-4-5'
enableCaching()

> system
(Large, stable instructions and reference material.)

> user
First question
```

### Anthropic through OpenRouter

Use an `open-router/` model name and call `enableCaching()`.

```convo
> define
__model='open-router/anthropic/claude-sonnet-4.5'
enableCaching()

> system
(Large, stable instructions and reference material.)

> user
First question
```

The model id must be a valid OpenRouter model id. Convo loads the list from OpenRouter and does not
complete requests for ids that are not in it.

## Convo caching features

### enableCaching

```convo
> define
enableCaching()
enableCaching('extended')
enableCaching('default','claude-sonnet-4-5-20250929')
```

`enableCaching(behavior?,model?)` adds an entry to the `__cacheBehaviors` variable.

- `behavior` defaults to `'default'`. How it is used depends on the provider, see the provider
  sections below.
- `model` limits the entry to one model. When omitted the entry applies to every model. Use the full
  resolved model name, not an alias. For OpenRouter this includes the `open-router/` prefix.
- Calling it more than once adds more entries.
- It has no effect in sandbox mode.

### cacheBreakpoint

`> cacheBreakpoint` marks the closest preceding content message, including system messages, as a
cache breakpoint. Everything up to and including that message is the cacheable prefix. The marker
message itself is removed from the flattened conversation and is not sent to the model. If there is
no earlier content message the marker is ignored.

```convo
> system
(Large reference material)

> cacheBreakpoint

> user
Question
```

Place breakpoints after stable content and before content that changes.

### Session ids

Text after `> cacheBreakpoint` is used as a session id for the request. The `__sessionId` variable
sets a default session id and a named breakpoint overrides it.

```convo
> cacheBreakpoint support-bot-v2
```

### What each provider receives

| Convo feature | OpenAI | Anthropic | OpenRouter |
|---|---|---|---|
| `enableCaching()` | No effect | Automatic breakpoints are added | Top-level `cache_control` is sent |
| `> cacheBreakpoint` | `prompt_cache_options:{mode:'explicit'}` on the message | `cache_control` on the message's last block | `prompt_cache_options:{mode:'explicit'}` on the message |
| Session id | Sent as `session_id` | Not sent | Sent as `session_id` |

## OpenAI

OpenAI prompt caching is automatic and needs no code changes.

- **Minimum size.** Prompts shorter than about 1,024 tokens are not cached. Longer prompts are
  cached in increments of about 128 tokens.
- **Prefix matching.** Only an identical prefix hits the cache. One changed token ends the match at
  that point.
- **Lifetime.** Entries usually last a few minutes of inactivity and are refreshed on use. Some
  models support extended retention of up to 24 hours.
- **Cost.** Cached input tokens are billed at a discount that varies by model.

### Improving hit rates with prompt_cache_key

OpenAI accepts a `prompt_cache_key` to group requests that share a prefix. Convo passes
`__modelParams` through to the request body.

```convo
> define
__modelParams={prompt_cache_key:"support-bot"}
```

On models that support extended retention you can also set `prompt_cache_retention` the same way.

### Breakpoints and session ids

`enableCaching()` does nothing for OpenAI. A `> cacheBreakpoint` writes `prompt_cache_options` on
the message, and a session id is sent as `session_id`. These fields are not needed for OpenAI's
automatic caching. Unless the documentation for your model calls for them, leave breakpoints and
session ids out of OpenAI conversations.

### Setup

Set the `openaiApiKey` param, for example in the `env` section of the CLI config:

```json
{
    "env":{
        "openaiApiKey":"sk-..."
    }
}
```

In code, `initOpenAiBackend(apiKey)` registers the OpenAI services.

## Anthropic

Anthropic caching is opt-in. The cacheable prefix is built in this order: tools, system prompt, then
messages. A change to an earlier part invalidates everything after it.

### How Convo builds the request

- Each `> cacheBreakpoint` adds `cache_control:{type:'ephemeral'}` to the marked block. For system
  messages that is the system text block. For other messages it is the last non-thinking block.
- With `enableCaching()`, three more breakpoints are added automatically on the last tool, the last
  system block and the last block of the last message. Blocks that already have a breakpoint are
  skipped.
- Anthropic allows at most 4 breakpoints per request. Explicit breakpoints are applied first, so
  they use the budget before automatic ones. Anything over 4 is silently dropped.
- The behavior name is ignored. Every request uses the default lifetime.
- On a growing conversation, the automatic breakpoint on the last message means each turn reads the
  cache written by the previous turn.

You can use explicit breakpoints without `enableCaching()`.

```convo
> define
__model='claude-sonnet-4-5'

> system
(Large reference material)

> cacheBreakpoint

> user
Question
```

### Limits

- **Minimum size.** About 1,024 tokens for most Sonnet and Opus models, and about 4,096 for Haiku
  4.5 and Opus 4.5. Shorter prompts are not cached and no error is returned.
- **Lifetime.** 5 minutes, refreshed each time the cache is read. Anthropic also offers a 1 hour
  lifetime, but the direct Anthropic converter does not request it. Use OpenRouter with
  `enableCaching('extended')` if you need it.
- **Cost.** Cache writes cost about 1.25x the base input price and cache reads about 0.1x. One cache
  hit within the lifetime is enough to come out ahead.

Convo's token usage for Anthropic includes cache reads and writes as input tokens and prices them
with these multipliers, so `tokenPrice` reflects caching.

### Setup

Register the Anthropic module and set the `anthropicApiKey` param:

```ts
import { anthropicApiKeyParam, convoAnthropicModule } from '@convo-lang/convo-lang';
import { initRootScope } from '@iyio/common';

initRootScope(scope=>{
    scope.addParams({[anthropicApiKeyParam.typeName]:process.env['ANTHROPIC_API_KEY']??''});
    scope.use(convoAnthropicModule);
});
```

The Convo CLI does not register the Anthropic module by default. The `convoAnthropicModule` line in
`convo-cli-module.ts` is commented out. Register it there or use OpenRouter from the CLI.

Model names can be the full name (`claude-sonnet-4-5-20250929`) or an alias (`claude-sonnet-4-5`).
When you pass a model to `enableCaching()`, use the full name.

## Anthropic through OpenRouter

### Setup

Set the `openRouterApiKey` param. The CLI registers the OpenRouter module for you:

```json
{
    "env":{
        "openRouterApiKey":"sk-or-..."
    }
}
```

In code, register the module yourself:

```ts
import { convoOpenRouterModule, openRouterApiKeyParam } from '@convo-lang/convo-lang';
import { initRootScope } from '@iyio/common';

initRootScope(scope=>{
    scope.addParams({[openRouterApiKeyParam.typeName]:process.env['OPENROUTER_API_KEY']??''});
    scope.use(convoOpenRouterModule);
});
```

`openRouterBaseUrl` defaults to `https://openrouter.ai/api`.

### Enabling caching

Models must start with `open-router/` followed by the OpenRouter model id. Avoid the bare
`open-router` model, which lets OpenRouter pick the model.

```convo
> define
__model='open-router/anthropic/claude-sonnet-4.5'
enableCaching()
```

Convo adds a single request-level `cache_control` field based on the behavior:

| Behavior | Sent |
|---|---|
| `'extended'` | `cache_control:{type:'ephemeral',ttl:'1h'}` |
| `'ephemeral'`, `'default'` or any other value | `cache_control:{type:'ephemeral'}` |

When several entries match the model, the last one wins. A `model` filter is compared to the full
model name including the prefix, for example `open-router/anthropic/claude-sonnet-4.5`.

```convo
> define
enableCaching('extended','open-router/anthropic/claude-sonnet-4.5')
```

Convo sends the field for every model that matches, so use the `model` argument to keep it away from
models that do not support it.

### Breakpoints and session ids

Unlike the direct Anthropic converter, the OpenRouter path does not turn `> cacheBreakpoint` into
Anthropic `cache_control` blocks. Use `enableCaching()` to control caching. Breakpoints write
`prompt_cache_options` on messages, and session ids are sent as `session_id`.

When caching is enabled and the conversation has imports that use the `!template` modifier, the name
of the last such import is sent as `session_id`. It replaces any breakpoint session id.

### Limits and cost

Minimum prompt sizes and lifetimes follow the underlying Anthropic model, and OpenRouter bills cache
reads and writes at the provider's rates. Convo prices OpenRouter usage with the model's base input
price, so `tokenPrice` does not reflect cache discounts or write surcharges. Check your OpenRouter
dashboard for actual cost.

## Convo response cache

The response cache stores complete responses in Convo. A hit returns the stored messages and skips
the provider call entirely.

### Enabling it

```convo
@cache
> user
Summarize the Convo-Lang project in one sentence.
```

- `@cache` on the last message of the conversation. A value selects a cache type, for example
  `@cache memory`.
- `__cache` variable. `true` uses the default cache and a string selects a cache type.
- `cache` option of `Conversation`. `true` uses the default cache and an array of
  `ConvoConversationCache` objects registers specific caches.

```ts
const convo=new Conversation({cache:true});
```

### Cache types

| Type | Used when |
|---|---|
| `localStorage` | Default in browsers |
| `vfs` | Default everywhere else |
| `memory` | Selected by name |
| `userVfs` | Selected by name |

Responses are stored and looked up using the flattened conversation. Canceled completions are not
stored. Set `logFlatCached` on the conversation to log both cached and uncached requests. The
`logFlat` option only logs requests that reach the model.

The response cache and provider prompt caching are independent. A response cache hit never reaches
the provider, so nothing is read from or written to the provider cache.

## Verifying that caching works

Turn on network logging to see the usage the provider reports:

```convo
> define
__logNetworkRequests=true
```

- Anthropic: look for `cache_creation_input_tokens` and `cache_read_input_tokens` in the logged
  response usage. The first request should show a write and later requests should show reads.
- OpenAI and OpenRouter: look for cached token counts in the logged `usage`, such as
  `prompt_tokens_details`, if the provider returns them.

To compare cost across turns, enable `__trackTokenUsage`. For Anthropic the price drops noticeably
when the cache is read.

## Troubleshooting

- **Never hits the cache.** The prompt is probably below the minimum size. For Anthropic, nothing
  is reported when a prompt is too short.
- **Changing content early in the prompt.** Timestamps, `now()`, `uuid()`, `dateTime()` or
  per-request state in system messages change the prefix every request. `@edge` messages are
  re-evaluated each request, so they bust the cache if their output changes. Anthropic moves all
  system messages into the system prompt, so a changing system message invalidates the cached
  messages after it. Put volatile values in the latest user message instead.
- **Changing tools.** Adding, removing or reordering functions changes the prefix. For Anthropic, tools
  are first in the prefix, so this invalidates everything.
- **Switching models.** Caches are per model.
- **Changing reasoning settings.** Changing `reasoningEffort` between requests can invalidate
  cached messages on Anthropic.
- **Too many breakpoints.** Anthropic accepts at most 4. Extra breakpoints are dropped without a
  warning.
- **`enableCaching()` does nothing.** It has no effect for direct OpenAI requests or in sandbox
  mode.
- **Cache expired.** Anthropic's default lifetime is 5 minutes. Requests spaced further apart than
  that miss the cache unless you use the 1 hour lifetime through OpenRouter.
- **Breakpoint ignored.** A breakpoint with no earlier content message does nothing.
