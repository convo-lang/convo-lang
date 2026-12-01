# Building Agents with Convo-Lang

This guide is for JavaScript and TypeScript developers building AI agents with Convo-Lang. It
covers:

- writing convo source in your code
- building up the context an agent sees
- data structures and JSON responses
- connecting application functions as tools using extern functions
- controlling where and when messages are evaluated with tags like `@edge`, `@top` and `@bottom`
- custom RAG providers
- custom import handlers
- binding user interfaces to conversations

For the full language reference see [convo-lang.md](./convo-lang.md).


## Index
- [How a Convo-Lang Agent Works](#how-a-convo-lang-agent-works)
- [Setup](#setup)
- [Writing Convo in JavaScript and TypeScript](#writing-convo-in-javascript-and-typescript)
- [Language Primer](#language-primer)
- [Data Structures](#data-structures)
- [JSON Mode](#json-mode)
- [The Conversation Object](#the-conversation-object)
- [Building Context](#building-context)
- [Controlling Message Placement and Evaluation](#controlling-message-placement-and-evaluation)
- [Other Useful Tags](#other-useful-tags)
- [Extern Functions](#extern-functions)
- [Custom RAG Providers](#custom-rag-providers)
- [Custom Import Handlers](#custom-import-handlers)
- [Binding UIs to Conversations](#binding-uis-to-conversations)
- [Persisting and Restoring Conversations](#persisting-and-restoring-conversations)
- [Secrets and Environment Values](#secrets-and-environment-values)
- [Running Completions on a Server](#running-completions-on-a-server)
- [Full Example - Support Agent](#full-example---support-agent)
- [Checklist](#checklist)
- [Troubleshooting](#troubleshooting)


## How a Convo-Lang Agent Works

An agent is a `Conversation` object plus the application code you connect to it.

1. You append convo source to the conversation. System prompts, types, function declarations,
   imports and user messages are all convo source.
2. When you call `completeAsync`, the conversation is flattened. Imports are loaded,
   `{{expressions}}` are evaluated, tags are applied and messages are ordered. The result is a list
   of plain messages and a set of variables.
3. The flattened conversation is converted into the request format of the model and sent.
4. If the model calls a function, the function runs, its result is appended and the conversation is
   completed again. This repeats until the model responds with text.
5. Every response, function call and function result is appended to the conversation as convo
   source.

Because everything is text, the full state of an agent is available as `conversation.convo`. You can
log it, store it, diff it and restore it later.


## Setup

```sh
npm install @convo-lang/convo-lang
```

Call `initConvo` once when your application starts. It registers completion providers and reads
API keys from environment variables.

```ts
import { initConvo } from '@convo-lang/convo-lang';

initConvo();
```

Environment variables read by `initConvo`:

| Variable                 | Description                                            |
|--------------------------|--------------------------------------------------------|
| `OPENAI_API_KEY`         | OpenAI API key                                         |
| `OPENAI_API_BASE_URL`    | Base URL of the OpenAI API or an OpenAI compatible API |
| `OPEN_ROUTER_API_KEY`    | OpenRouter API key                                     |
| `OPEN_ROUTER_BASE_URL`   | Base URL of the OpenRouter API                         |
| `ANTHROPIC_API_KEY`      | Anthropic API key                                      |
| `ANTHROPIC_BASE_URL`     | Base URL of the Anthropic API                          |
| `CONVO_API_BASE_URL`     | URL of the Convo-Lang API used by the `http-relay` provider. Defaults to `/api/convo-lang` |

Keys can also be passed directly, and `envPrefix` adds a prefix to the names of the environment
variables.

```ts
initConvo({
    openAiApiKey:config.openAiApiKey,
    anthropicApiKey:config.anthropicApiKey,
});

// Reads MY_APP_OPENAI_API_KEY, MY_APP_ANTHROPIC_API_KEY and so on
initConvo({envPrefix:'MY_APP_'});
```

`defaultProviders` controls which built-in providers are registered.

- On a server, `open-ai`, `open-router` and `anthropic` are registered by default.
- In the browser, only `http-relay` is registered by default. It sends completions to a Convo-Lang
  API server so API keys are never exposed to the client. See
  [Running Completions on a Server](#running-completions-on-a-server).
- Set `defaultProviders` to `null` to register no built-in providers, and register your own with
  `additionalModules`.

```ts
// Only register the Anthropic provider
initConvo({defaultProviders:['anthropic']});
```

Only the first call to `initConvo` takes effect. If the root scope has already been initialized by
other code, `initConvo` does nothing and logs a warning. Pass `noWarnAlreadyInited:true` to hide the
warning.

The model can be set with the `defaultModel` option of a `Conversation` or with the `__model`
variable in convo source.

``` convo
> define
__model='gpt-4.1'
```


## Writing Convo in JavaScript and TypeScript

There are two ways to write convo source in JavaScript and TypeScript.

### The `convo` template literal

The `convo` tagged template literal is best for simple one-off prompts. It creates a conversation,
completes it when awaited and returns the result. JSON responses are parsed automatically.

```ts
import { convo } from '@convo-lang/convo-lang';

const tagline=await convo`
> system
You write short product taglines.

> user
Write a tagline for a waterproof hiking boot.
`;
```

Functions interpolated into the template are registered as extern functions the model can call.

```ts
const getForecast=async (city:string)=>weatherApi.getForecastAsync(city);

const answer=await convo`
> extern getForecast(city:string)

> user
Should I bring an umbrella to Chicago tomorrow?
`;
```

Use the template literal when there is no ongoing conversation to manage. For agents, use the
`Conversation` class.

### `/*convo*/` strings

When building convo source for a `Conversation`, prefix template literals with a `/*convo*/`
comment. The Convo-Lang VSCode extension highlights both the comment and the template literal as
convo source in JavaScript and TypeScript files.

```js
const hello=convo`
> user
hi
`

const goodbye=/*convo*/`
> user
bye
`
```

```ts
const conversation=new Conversation();

conversation.append(/*convo*/`
> system
You are a friendly support agent for Acme Outdoor.
`);
```

Indentation inside the template literal is allowed, so convo source can be indented to match the
surrounding code.

### `${...}` vs `{{...}}`

These look similar but run at different times.

- `${...}` is JavaScript interpolation. It runs once, when the string is built.
- `{{...}}` is a convo expression. It is evaluated every time the conversation is flattened, using
  the current value of convo variables.

```ts
conversation.append(/*convo*/`
> define
storeName=${JSON.stringify(store.name)}

@edge
> system
You work for {{storeName}}. The cart has {{cart.length}} items.
`);
```

### Escaping untrusted text

User input and documents can contain lines that look like convo syntax, such as a line starting
with `>`. When inserting untrusted text into convo source yourself, escape it with `escapeConvo`.

```ts
import { escapeConvo } from '@convo-lang/convo-lang';

conversation.append(/*convo*/`
> user
Summarize this email:

${escapeConvo(emailBody)}
`);
```

`appendUserMessage` escapes its content for you.

```ts
conversation.appendUserMessage(userInput);
```


## Language Primer

A short overview of the syntax used in this guide.

### Messages

Messages start with `>` followed by a role.

``` convo
> system
You are a helpful assistant.

> assistant
How can I help?

> user
What are your store hours?
```

- `system` - instructions for the model
- `assistant` - messages from the model
- `user` - messages from the user
- `define` - variables and types
- `call` and `result` - function calls and their results, written by the runtime

### Variables and expressions

Variables are defined in `> define` messages and inserted into content with `{{...}}`.

``` convo
> define
userName='Maya'
plan='pro'
cart=[]

> system
You are helping {{userName}}, who is on the {{plan}} plan.
```

Expressions can call functions such as `add`, `eq`, `not`, `toJson` and `dateTime`.

``` convo
> system
Today is {{dateTime()}}. The cart has {{cart.length}} items.
```

#### Nested paths

Assigning to a nested path creates any missing objects along the path. When a key is a number, an
array is created instead of an object.

``` convo
> define
users.matt.hobby='base ball'
animals.0={name:'cat'}

adminName='mat'
setVar('admins.{{adminName}}.nickname','Lil Mat')
```

Resulting variables:
```json
{
    "users": {
        "matt": {
            "hobby": "base ball"
        }
    },
    "animals": [
        {
            "name": "cat"
        }
    ],
    "admins": {
        "mat": {
            "nickname": "Lil Mat"
        }
    }
}
```

The `setVar` function takes the path as a string. This lets you build paths dynamically with
`{{...}}`, such as `admins.{{adminName}}.nickname`.

### Comments
``` convo
// Developer comment. Ignored.

# Documentation comment. Describes the next function, type or property to the model.
```

### Functions with a body

Functions can be implemented directly in convo. Most agents implement functions in JavaScript
instead, see [Extern Functions](#extern-functions).

``` convo
# Adds two numbers
> addNumbers(
    a:number
    b:number
) -> (
    return(add(a b))
)
```

### Tags

Tags start with `@` and apply to the next message or function.

``` convo
@edge
> system
Current time: {{dateTime()}}
```


## Data Structures

Types are defined in `> define` messages. Type names start with an upper case letter.

``` convo
> define
OrderStatus=enum('pending' 'shipped' 'delivered' 'cancelled')

OrderItem=struct(
    # Product SKU
    sku:string
    quantity:int
)

Order=struct(
    id:string
    status:OrderStatus
    items:array(OrderItem)
    # Tracking number once the order has shipped
    trackingNumber?:string
)
```

- Primitive types: `string`, `number`, `int`, `boolean`, `time`, `any`, `null` and `undefined`
- `enum(...)` restricts a value to a list of values
- `struct(...)` defines an object
- `array(Type)` defines an array
- A `?` after a property name makes it optional
- `#` comments describe properties to the model

Types are used for function parameters, JSON responses and creating values with defaults.

``` convo
> define
Settings=struct(
    theme:string='light'
    notifications:boolean=true
)

settings=new(Settings)
```

### Defining types from Zod

Types can also be defined from Zod schemas.

```ts
import { z } from 'zod';

const TicketSchema=z.object({
    category:z.enum(['billing','shipping','technical','other']).describe('Category of the issue'),
    summary:z.string(),
    urgent:z.boolean(),
});

conversation.defineType({name:'Ticket',type:TicketSchema});
```


## JSON Mode

The `@json` tag requests a JSON response matching a type.

``` convo
> define
Product=struct(
    name:string
    priceUsd:number
    tags:array(string)
)

@json Product
> user
Suggest a tent for a family of four.
```

Use `Type[]` for an array.

``` convo
@json Product[]
> user
Suggest three tents for winter camping.
```

Simple types can be defined inline. Inline types must be on a single line and can't use comments.

``` convo
@json = struct(title:string summary:string)
> user
Summarize our return policy.
```

`@json` without a type asks for any JSON object.

### Reading JSON in JavaScript

`completeJsonAsync` completes the conversation and parses the response.

```ts
conversation.append(/*convo*/`
@json Product[]
> user
Suggest three tents for winter camping.
`);

const products=await conversation.completeJsonAsync();
```

`completeJsonSchemeAsync` takes a Zod schema and a user message.

```ts
const ticket=await conversation.completeJsonSchemeAsync(TicketSchema,'My order arrived damaged.');
```

With the `convo` template literal, a Zod schema can be passed directly after `@json`. The schema
must be the first value interpolated into the template.

```ts
const ticket=await convo`
@json ${TicketSchema}
> user
Create a ticket for: ${message}
`;
```

### Assigning responses to variables

The `@assign` tag stores the response of a message in a variable. JSON responses are parsed.

``` convo
@json Ticket
@assign ticket
> user
Create a ticket from my last message.
```

The variable can be read in later messages with `{{ticket.summary}}`, or in JavaScript with
`conversation.getVar('ticket')`.


## The Conversation Object

### Creating a conversation

```ts
import { Conversation } from '@convo-lang/convo-lang';

const conversation=new Conversation({
    defaultModel:'gpt-4.1',
    defaultVars:{
        userName:user.name,
    },
    externFunctions:{
        lookupOrder,
    },
});
```

Create one `Conversation` per chat session and call `dispose()` when it is no longer needed.

### Appending messages

```ts
// Any convo source
conversation.append(/*convo*/`
> system
You are a friendly support agent.
`);

// A user message. Content is escaped
conversation.appendUserMessage('Where is my order?');

// Variables as a define message
conversation.appendDefineVars({plan:'pro',cartTotal:42});
```

### Completing

```ts
const completion=await conversation.completeAsync();

console.log(completion.message?.content);
```

The completion includes:

- `status` - `complete`, `busy`, `error` or `disposed`
- `message` - the last message returned by the model
- `messages` - all messages returned, including function calls
- `returnValues` - values returned by functions called during the completion
- `flat` - the flattened conversation

Only one completion runs at a time. Calling `completeAsync` while a completion is running returns a
completion with a status of `busy`.

`completeUserMessageAsync` appends a user message and completes in one call.

```ts
const completion=await conversation.completeUserMessageAsync(userInput);
```

### Syncing application state

Values changed by your application can be written to the conversation as variables.

- `appendDefineVars` appends a `> define` message immediately.
- `queueVarChange` queues a change that is appended just before the next completion. Use it for
  values that change often, such as form fields, so only the latest value is written.

```ts
conversation.queueVarChange('selectedProductId',product.id);
```

Extern functions can set nested values with a dotted path. Missing objects along the path are
created, and numeric keys create arrays, the same as in convo source. See
[Reading and setting variables](#reading-and-setting-variables-with-getcurrentconvofunctioncallctx).

```ts
const setHobby=(userName:string,hobby:string)=>{
    const callCtx=getCurrentConvoFunctionCallCtx();
    callCtx?.ctx.setVar(`users.${userName}.hobby`,hobby);
    return `Set the hobby of ${userName}`;
}
```


## Building Context

Context is everything the model sees. In Convo-Lang it is built from convo source, imports and
variables.

### System prompts and variables

```ts
conversation.append(/*convo*/`
> define
storeName='Acme Outdoor'

> system
You are a support agent for {{storeName}}. Answer in two or three sentences.
Ask one question at a time.
`);
```

### Imports

The `@import` tag loads other convo files, documents and modules.

``` convo
@import ./agents/support-persona.convo
@import ./knowledge/return-policy.md
@import ./src/types.ts !file
```

- Convo files are parsed and merged into the conversation.
- Other files are added as content in a system message.
- Imports are loaded each time the conversation is flattened.

Which paths can be imported depends on the import services registered in your application. Standard
imports starting with `std://` are always available. To load imports from a database, CMS or any
other source, see [Custom Import Handlers](#custom-import-handlers).

Common import modifiers:

| Modifier         | Description                                                           |
|------------------|-----------------------------------------------------------------------|
| `!file`          | Wraps the content in a `FILE_CONTENT` tag with name and path          |
| `!tag:NAME`      | Wraps the content in an XML tag named `NAME`                          |
| `!system`        | Imports only the system messages of a convo file                      |
| `!role:NAME`     | Sets the role of the message content is imported into                 |
| `as NAME`        | Assigns the content to a variable instead of adding it to context    |

### Default variables

`defaultVars` are available to every expression but are not written to the conversation source.
They are a good fit for values your application already knows, such as the current user.

```ts
const conversation=new Conversation({
    defaultVars:{
        userName:user.name,
        plan:user.plan,
    },
});
```

``` convo
@condition plan pro
> system
{{userName}} is a pro member. Offer free expedited shipping.
```

`getDefaultVars` is called before every flattening and can return values that change over time.

```ts
const conversation=new Conversation({
    getDefaultVars:()=>({
        cartItemCount:cart.items.length,
    }),
});
```


## Controlling Message Placement and Evaluation

By default messages are evaluated top to bottom and sent in the order they appear. These tags change
that.

### `@edge`

Edge messages are evaluated after all other messages, using the latest state of the conversation.
They stay in their position but always show current values.

Without `@edge`, a system message that displays a variable is evaluated before the messages that
change the variable, so it shows a stale value.

``` convo
> define
cart=[]

@edge
> system
Current cart:
{{toJson(cart)}}
```

Use `@edge` for any message that displays state changed by functions, define messages or your
application.

### `@top`

Moves a message to the start of the conversation. `@top` is an alias for `@order 0`.

``` convo
@import ./knowledge/return-policy.md

@top
> system
You are a support agent for Acme Outdoor.
```

This is useful when imports or templates add messages before the message that should come first.

### `@order`

Sorts messages by an order value. Messages without an order are treated as having an order equal to
the number of messages, so ordered messages are placed before them, lowest order first. Negative
values are offsets from the number of messages.

``` convo
@order 1
> system
Follow the company tone guide.

@top
> system
You are a support agent for Acme Outdoor.
```

### `@bottom`

Moves a message to just before the last user message, or to the end of the conversation if there is
no user message. Bottom messages are evaluated as edge messages. The relative order of bottom
messages is preserved.

``` convo
@bottom
> system
Current cart:
{{toJson(cart)}}

Selected product: {{selectedProductId}}
```

`@bottom` is the best place for state the model needs to see right before it responds.

### Combining placement and prompt caching

Model providers cache the longest unchanged start of a request. Keep stable content such as
personas, policies and types at the top, and put state that changes on every turn in `@bottom`
messages. The start of the request then stays the same between turns and can be cached.

``` convo
@top
> system
You are a support agent for Acme Outdoor.

@import ./knowledge/return-policy.md

@bottom
> system
Current cart:
{{toJson(cart)}}
```


## Other Useful Tags

| Tag                     | Applies to | Description                                                                                      |
|-------------------------|------------|--------------------------------------------------------------------------------------------------|
| `@condition`            | Message    | Includes the message only when the condition is true                                             |
| `@json`                 | Message    | Requests a JSON response. See [JSON Mode](#json-mode)                                            |
| `@hidden`               | Message    | Sent to the model but not displayed to the user                                                  |
| `@renderOnly`           | Message    | Displayed to the user but not sent to the model                                                  |
| `@disableAutoComplete`  | Function   | The function result is not sent back to the model for a new response                             |
| `@import`               | Message    | Imports convo files, documents and modules                                                       |
| `@call`                 | Message    | Controls tool calling. `@call` requires a call, `@call none` disables calls, `@call name` requires a specific function |
| `@responseModel`        | Message    | Completes the message with a specific model                                                      |
| `@cache`                | Message    | Caches the response of the conversation                                                          |
| `@clear`                | Message    | Removes preceding user and assistant messages from the flattened conversation                    |
| `@noClear`              | Message    | Keeps a message when a later message uses `@clear`                                               |

### `@condition`

Conditions can be a variable name, a variable name and value, or an expression.

``` convo
// Truthy check
@condition isMember
> system
The user is a member.

// Negation
@condition !isMember
> system
The user is a guest. Mention the membership program once.

// Equality using the string value of the variable
@condition plan pro
> system
The user is on the pro plan.

// Expression
@condition = and(isMember gt(cartTotal 100))
> system
The order qualifies for free shipping.
```

Combine `@condition` with `@edge` when the condition depends on state that changes during the
conversation.

### `@hidden` and `@renderOnly`

``` convo
@hidden
> user
<moderator>
The user has been waiting for five minutes. Apologize for the delay.
</moderator>

@renderOnly
> assistant
Your order history is shown below.
```

### `@call`

``` convo
@call lookupOrder
> user
Where is order A100?
```

### `@responseModel`

``` convo
@responseModel gpt-4.1-mini
> user
Classify this message as a question or a complaint.
```

### `@cache`

Caching returns a stored response when the flattened conversation matches a previous one. By
default responses are cached in local storage in the browser and the virtual file system on a
server. It is useful for tests and development. Caching can also be enabled with `__cache=true`.

``` convo
@cache
> user
List the planets in our solar system.
```

### `@clear` and `@noClear`

`@clear` resets the chat history the model sees while keeping system messages and the source of the
conversation.

``` convo
@noClear
> assistant
Welcome back! Your last order shipped yesterday.

@clear
> user
Let's start over. I want to return a jacket.
```


## Extern Functions

Extern functions are declared in convo and implemented in JavaScript. They are how agents read from
and act on your application.

### Declaring and implementing

Declare the function in convo with the `extern` keyword. `#` comments describe the function and its
parameters to the model.

``` convo
# Looks up the status of an order
> extern lookupOrder(
    # Id of the order
    orderId:string
)

# Creates a support ticket
> extern createTicket(
    category:enum('billing' 'shipping' 'technical' 'other')
    summary:string
)
```

Implement the functions with the `externFunctions` option.

```ts
const conversation=new Conversation({
    externFunctions:{
        lookupOrder:async (orderId:string)=>{
            const order=await db.orders.getAsync(orderId);
            return order?{id:order.id,status:order.status}:'Order not found';
        },
        createTicket:async (category:string,summary:string)=>{
            const ticket=await tickets.createAsync({category,summary});
            return `Ticket ${ticket.id} created`;
        },
    },
});
```

Or with `implementExternFunction`.

```ts
conversation.implementExternFunction('lookupOrder',async (orderId:string)=>{
    return await db.orders.getAsync(orderId);
});
```

Arguments are passed positionally in the order the parameters are declared. Declare optional
parameters last. When a function has several optional parameters, accept a single struct parameter
so the implementation receives one object.

``` convo
> define
TicketInput=struct(
    category:enum('billing' 'shipping' 'technical' 'other')
    summary:string
    orderId?:string
    productName?:string
)

# Creates a support ticket
> extern createTicket(ticket:TicketInput)
```

```ts
createTicket:async (ticket:TicketInput)=>{
    return await tickets.createAsync(ticket);
}
```

### Return values

The return value of a function is written to a `> result` message and sent back to the model, which
then responds or calls another function.

- Return objects for data the model should reason about.
- Return strings for instructions, such as `'The order was cancelled. Tell the user a refund takes 5 days.'`
- Throwing an error stops the completion. To let the model handle a failure, return a description
  of the error instead.

### Reading and setting variables with `getCurrentConvoFunctionCallCtx`

`getCurrentConvoFunctionCallCtx` returns the scope and execution context of the function being
called. Use it to read and set convo variables and to access the `Conversation`.

The context is only defined during the synchronous part of the call. Async functions must call it
before their first `await`.

```ts
import { getCurrentConvoFunctionCallCtx } from '@convo-lang/convo-lang';

const addToCart=async (sku:string,quantity:number)=>{
    const callCtx=getCurrentConvoFunctionCallCtx();// must be called before the first await
    const product=await catalog.getAsync(sku);
    if(!product){
        return `No product found with SKU ${sku}`;
    }
    const cart=callCtx?.ctx.getVar('cart')??[];
    callCtx?.ctx.setVar(true,[...cart,{sku,name:product.name,quantity}],'cart');
    return `Added ${quantity} ${product.name} to the cart`;
}
```

Shared variables set during a function call are written to the result message along with the
return value, so the change is part of the conversation source and is restored with it. Combined
with an `@edge` or `@bottom` message, the model always sees the current value.

``` convo
> define
cart=[]

# Adds a product to the cart
> extern addToCart(sku:string quantity:int)

@bottom
> system
Current cart:
{{toJson(cart)}}
```

`callCtx.ctx.convo.conversation` is the `Conversation` that called the function. Default variables,
such as the current user id, can be read with `callCtx.ctx.getVar('userId')`.

### `@disableAutoComplete`

By default the result of a function is sent back to the model for a new response. Functions tagged
with `@disableAutoComplete` end the completion after they run. This is useful for functions that
display UI or hand control back to your application.

``` convo
# Displays a product card to the user
@disableAutoComplete
> extern showProduct(sku:string)
```

```ts
showProduct:(sku:string)=>{
    ui.showProductCard(sku);
    return 'Product card displayed';
}
```

The values returned by called functions are available as `completion.returnValues`.

Passing `returnOnCalled:true` to `completeAsync` does the same for every function in a single
completion.

```ts
const completion=await conversation.completeAsync({returnOnCalled:true});
```

### Control results

A function can return a control result to respond with fixed messages instead of asking the model.
The `source` value is written as the function result and the messages are appended as if the model
returned them. The model is not called again.

```ts
import { convoControlResult, convoControlResultKeys } from '@convo-lang/convo-lang';

const checkAccountStatus=async ()=>{
    const account=await accounts.getAsync(userId);
    if(account.suspended){
        return {
            [convoControlResult]:true,
            [convoControlResultKeys.source]:{suspended:true},
            [convoControlResultKeys.messages]:[{
                role:'assistant',
                content:'Your account is suspended. Please contact billing at billing@acme.com.',
            }],
        };
    }
    return {suspended:false};
}
```

### Task labels

The `@taskName` tag displays a task in the UI while a function runs. See
[Binding UIs to Conversations](#binding-uis-to-conversations).

``` convo
@taskName Looking up order
> extern lookupOrder(orderId:string)
```


## Custom RAG Providers

RAG adds documents related to the user's message to the conversation. Convo-Lang handles when
retrieval happens and how documents are added. Your application provides the search.

### Enabling RAG

RAG is enabled with the `@rag` tag, the `enableRag` function or the `__rag` variable. Values passed
to `@rag` and `enableRag` are passed to your RAG callback and can be used to select which documents
to search.

``` convo
@rag kb/returns kb/shipping
> system
Answer questions using the provided documents.
```

``` convo
> define
enableRag('kb/returns')
```

When RAG is enabled, the RAG callback is called before each completion where the last message is a
user message.

### Implementing a RAG callback

Pass a `ragCallback` when creating the conversation. The callback receives:

- `lastMessage` - the flattened user message to search for
- `params` - the value of `__ragParams`. Values passed to `@rag` and `enableRag` are in `params['values']`
- `tolerance` - the value of `__ragTol`, defaults to `1.2`
- `flat` and `conversation` - the flattened conversation and the `Conversation`

The callback returns one or more document references, or null if nothing matches. The `content` of
each document is added to the conversation.

This example uses a simple in-memory keyword search.

```ts
import { Conversation, ConvoRagCallback } from '@convo-lang/convo-lang';

interface KbDoc
{
    path:string;
    content:string;
}

const kbDocs:KbDoc[]=[
    {path:'kb/returns/policy',content:'Items can be returned within 30 days with a receipt.'},
    {path:'kb/returns/damaged',content:'Damaged items are replaced free of charge.'},
    {path:'kb/shipping/times',content:'Standard shipping takes 3 to 5 business days.'},
];

const searchKb=(query:string,paths:string[]|undefined,limit=3):KbDoc[]=>{
    const words=query.toLowerCase().split(/\W+/).filter(w=>w.length>2);
    return kbDocs
        .filter(d=>!paths?.length || paths.some(p=>d.path.startsWith(p)))
        .map(doc=>({doc,score:words.filter(w=>doc.content.toLowerCase().includes(w)).length}))
        .filter(r=>r.score>0)
        .sort((a,b)=>b.score-a.score)
        .slice(0,limit)
        .map(r=>r.doc);
}

const ragCallback:ConvoRagCallback=async ({lastMessage,params})=>{
    const paths=params['values'];
    const docs=searchKb(lastMessage.content??'',Array.isArray(paths)?paths:undefined);
    return docs.map(d=>({content:d.content}));
}

const conversation=new Conversation({ragCallback});
```

### Using other stores

The callback can search any source. The keyword search above can be replaced with:

- a vector store - embed `lastMessage.content`, query for the nearest documents and use `tolerance`
  as the maximum distance
- a graph store - find entities in the message and return related nodes and their relationships
- a full text search engine, a database query or an internal API
- a combination of sources, merged and ranked by your application

Additional metadata, such as document ids and source urls, can be included in the document
references. Document references are stored on the RAG message as `@docRef` tags, so a UI can display
sources.

### How documents are added

Retrieved documents are appended to the conversation as a `> rag` message. When the conversation is
sent to the model, the content of the RAG message is added to the end of the user message it was
retrieved for. RAG messages are written to the conversation source, so the documents an answer was
based on are recorded with it.

Setting `__rag` to a number sends only the last N RAG messages to the model, which keeps long
conversations small.

``` convo
> define
__rag=3
```

### Customizing RAG content

A `> ragTemplate` message controls how documents are inserted. `$$RAG$$` is replaced with the
content of the documents.

``` convo
> ragTemplate
Use the following documents to answer. If the documents don't answer the question, say so.

<DOCUMENTS>
$$RAG$$
</DOCUMENTS>
```

`> ragPrefix` and `> ragSuffix` messages add text before and after the documents when no template is
defined.

``` convo
> ragPrefix
<DOCUMENTS>

> ragSuffix
</DOCUMENTS>
```

The same values can be set with the `ragTemplate`, `ragPrefix` and `ragSuffix` conversation options.
Messages in the conversation override the options.

```ts
const conversation=new Conversation({
    ragCallback,
    ragPrefix:'<DOCUMENTS>',
    ragSuffix:'</DOCUMENTS>',
});
```


## Custom Import Handlers

Import handlers load the content of `@import` tags. A custom handler lets agents import prompts,
documents and tools from a database, a CMS or any other source.

Each import returns one or more `ConvoModule` objects:

- `convo` - convo source merged into the conversation
- `content` - text content added as a system message
- `externFunctions` - extern function implementations registered with the conversation
- `name`, `uri` and `filePath` - identify the module

A module is only imported once per conversation. If a handler returns null, the import fails with a
not found error.

### Import services

A `ConvoImportService` decides which imports it can handle with `canImport` and loads them with
`handleImport`. Services are checked in order of `priority`, highest first, and the first service
that can import a path is used.

This example loads a per-tenant prompt library using `prompts://` paths. Each prompt can bring its
own tools.

``` convo
@import prompts://support-agent
@import prompts://return-policy
```

```ts
import { ConvoImport, ConvoImportService, ConvoImportTest, ConvoModule } from '@convo-lang/convo-lang';

const promptPrefix='prompts://';

/**
 * Imports prompts from the prompt library of a tenant
 */
export class PromptLibraryImportService implements ConvoImportService
{
    public readonly priority=10;

    private readonly tenantId:string;

    public constructor(tenantId:string)
    {
        this.tenantId=tenantId;
    }

    public canImport(path:string,importTest:ConvoImportTest):boolean
    {
        return importTest.name.startsWith(promptPrefix);
    }

    public async handleImport(_import:ConvoImport):Promise<ConvoModule|null>
    {
        const id=_import.name.substring(promptPrefix.length);
        const prompt=await promptStore.getAsync(this.tenantId,id);
        if(!prompt){
            return null;
        }
        return {
            name:_import.name,
            uri:_import.name,
            convo:prompt.source,
            externFunctions:prompt.toolNames?getTenantTools(this.tenantId,prompt.toolNames):undefined,
        };
    }
}
```

Pass services to a conversation with the `importServices` option. The option replaces the default
services, so include `convoImportService.all()` to keep the registered services, such as file system
and HTTP imports.

```ts
import { Conversation, convoImportService } from '@convo-lang/convo-lang';

const conversation=new Conversation({
    importServices:[
        ...convoImportService.all(),
        new PromptLibraryImportService(tenant.id),
    ],
});
```

Creating the service per conversation scopes imports to the current tenant. To make a service
available to every conversation, register it as a provider of `convoImportService` in your
application scope.

### The `importHandler` option

For simple cases, pass a function with the `importHandler` option. The handler handles every import
except `std://` imports and replaces all import services.

```ts
const conversation=new Conversation({
    importHandler:async (_import)=>{
        const prompt=await promptStore.getAsync(tenant.id,_import.name);
        return prompt?{name:_import.name,convo:prompt.source}:null;
    },
});
```


## Binding UIs to Conversations

A UI binds to the flattened conversation. It contains the messages to display and the current
variable state.

### Flattened messages and variables

The conversation is flattened automatically after messages are appended. `flatSubject` emits each
new flattening and `flat` holds the latest.

```ts
const sub=conversation.flatSubject.subscribe(flat=>{
    if(!flat){
        return;
    }

    const visible=flat.messages.filter(m=>
        (m.isUser || m.isAssistant) &&
        m.content!==undefined &&
        m.renderTarget!=='hidden'
    );
    renderMessages(visible);

    renderCart(flat.vars['cart']??[]);
});
```

Useful properties of flattened messages:

| Property                    | Description                                                       |
|-----------------------------|-------------------------------------------------------------------|
| `role`                      | Role of the message                                               |
| `content`                   | Content with all expressions evaluated                            |
| `isUser`, `isAssistant`, `isSystem` | Type of content message                                   |
| `tags`                      | Tags of the message as a name to value map                        |
| `renderOnly`                | Displayed to the user but not sent to the model                   |
| `renderTarget`              | Where the message should render. `hidden` for `@hidden` messages  |
| `isSuggestion`              | The message is a clickable suggestion created with `@suggestion`  |
| `called`, `calledParams`, `calledReturn` | A function result, its arguments and its return value |
| `docRefs`                   | Documents referenced by RAG messages                              |

`flat.vars` contains the shared variables of the conversation, including variables set by extern
functions. A UI can render state such as a cart or a form directly from `flat.vars` while the model
sees the same values through `@edge` and `@bottom` messages.

Single variables can be read with `conversation.getVar('cart')`.

### Function results as UI

Because function results include their arguments and return values, a UI can render them as
components.

```ts
const orderLookups=flat.messages.filter(m=>m.called?.name==='lookupOrder');
for(const m of orderLookups){
    renderOrderCard(m.calledReturn);
}
```

### Loading, tasks and streaming

```ts
// Show a loading indicator
conversation.isCompletingSubject.subscribe(isCompleting=>setLoading(isCompleting));

// Show task labels, such as those defined with @taskName
conversation.openTasksSubject.subscribe(tasks=>setTasks(tasks.map(t=>t.name)));

// Stream response text
const conversation=new Conversation({enableStreaming:true});
conversation.onChunk.subscribe(chunk=>{
    if(chunk.type==='content' && chunk.chunk){
        appendStreamingText(chunk.chunk);
    }
});
```

`onAppend` emits the convo source and messages each time something is appended, which is useful for
saving the conversation as it changes.

### React

React applications can use the Convo-View components from `@convo-lang/convo-lang-react`, such as
`ConversationView`, which render a `Conversation` with streaming, suggestions, components and
debugging tools.


## Persisting and Restoring Conversations

`conversation.convo` returns the full convo source of the conversation, including responses,
function calls, results and RAG messages.

```ts
await sessions.saveAsync(sessionId,conversation.convo);
```

Restore it by passing the source as `initConvo`, or by appending it.

```ts
const saved=await sessions.getAsync(sessionId);

const conversation=new Conversation({
    initConvo:saved,
    externFunctions,
    ragCallback,
});
```

Options such as `externFunctions`, `ragCallback`, `importServices` and `defaultVars` are not part of
the source and must be passed again. Imports are loaded again when the conversation is flattened, so
they reflect the current version of each imported file or module.


## Secrets and Environment Values

Anything in convo source or variables can end up in the context sent to the model, the saved
conversation source or the UI.

- Keep API keys and credentials inside your extern function implementations. They run in your
  process and never enter the conversation.
- Use `defaultVars` for values the agent is allowed to see, such as the user's name.
- Use `unregisteredVars` for values used during execution that should not be written to the
  conversation source, such as environment specific paths.

```ts
conversation.unregisteredVars['__cwd']='/srv/app/data';
```


## Running Completions on a Server

In browser applications, API keys must stay on a server. `HttpConvoCompletionService` sends
flattened conversations to a Convo-Lang API for completion. In the browser, `initConvo` registers
the `http-relay` provider, which uses `HttpConvoCompletionService`, by default. The conversation, extern functions and
RAG callback run in the browser and only the completion runs on the server.

`convoApiBaseUrl` sets the URL of the Convo-Lang API used by the `http-relay` provider. It defaults
to `/api/convo-lang`, on the same origin as the frontend. Use a full URL when the API is hosted on
a different domain than the frontend.

```ts
import { initConvo } from '@convo-lang/convo-lang';

initConvo({convoApiBaseUrl:'https://api.example.com/api/convo-lang'});
```

The URL can also be set with the `CONVO_API_BASE_URL` environment variable on a server. In browser
code, pass `convoApiBaseUrl` directly. Bundlers such as Next.js only replace environment variables
that are written out in full, such as `process.env.NEXT_PUBLIC_CONVO_API_BASE_URL`, so `initConvo`
usually can't read them in the browser.

```ts
initConvo({convoApiBaseUrl:process.env.NEXT_PUBLIC_CONVO_API_BASE_URL});
```

To use a different endpoint for a single conversation, pass a completion service.

```ts
import { Conversation, HttpConvoCompletionService } from '@convo-lang/convo-lang';

const conversation=new Conversation({
    completionService:new HttpConvoCompletionService({endpoint:'/api/convo-lang'}),
});
```

The endpoint can also be set in convo source with the `__convoEndpoint` variable.

``` convo
> define
__convoEndpoint='/api/convo-lang'
```

The Convo-Lang CLI can run a compatible API server.

```sh
convo --api --api-port 7222 --api-cors
```

Because flattening happens in the browser, system prompts are visible to the client. If prompts or
tools must stay private, run the `Conversation` on your server and send only messages to the
browser.


## Full Example - Support Agent

`support-agent.ts`
```ts
import { Conversation, ConvoRagCallback, convoImportService, getCurrentConvoFunctionCallCtx, initConvo } from '@convo-lang/convo-lang';
import { PromptLibraryImportService } from './PromptLibraryImportService';

initConvo();

const ragCallback:ConvoRagCallback=async ({lastMessage,params})=>{
    const paths=params['values'];
    const docs=await kb.searchAsync(lastMessage.content??'',Array.isArray(paths)?paths:undefined);
    return docs.map(d=>({content:d.content}));
}

export const createSupportAgent=(user:User,savedConvo?:string):Conversation=>{
    const conversation=new Conversation({
        defaultModel:'gpt-4.1',
        enableStreaming:true,
        ragCallback,
        initConvo:savedConvo,
        importServices:[
            ...convoImportService.all(),
            new PromptLibraryImportService(user.tenantId),
        ],
        defaultVars:{
            userName:user.name,
            plan:user.plan,
        },
        externFunctions:{
            lookupOrder:async (orderId:string)=>{
                const order=await orders.getAsync(user.id,orderId);
                return order?{id:order.id,status:order.status,trackingNumber:order.trackingNumber}:'Order not found';
            },
            addToCart:async (sku:string,quantity:number)=>{
                const callCtx=getCurrentConvoFunctionCallCtx();// must be called before the first await
                const product=await catalog.getAsync(sku);
                if(!product){
                    return `No product found with SKU ${sku}`;
                }
                const cart=callCtx?.ctx.getVar('cart')??[];
                callCtx?.ctx.setVar(true,[...cart,{sku,name:product.name,quantity}],'cart');
                return `Added ${quantity} ${product.name} to the cart`;
            },
            showProduct:(sku:string)=>{
                ui.showProductCard(sku);
                return 'Product card displayed';
            },
        },
    });

    if(!savedConvo){
        conversation.append(/*convo*/`
            @import prompts://support-persona

            > define
            cart=[]

            @top
            > system
            You are a support agent for Acme Outdoor helping {{userName}}.
            Answer in two or three sentences and ask one question at a time.

            @condition plan pro
            > system
            {{userName}} is a pro member. Offer free expedited shipping.

            @rag kb/returns kb/shipping
            > system
            Use the provided documents to answer policy questions.

            # Looks up the status of an order
            @taskName Looking up order
            > extern lookupOrder(
                # Id of the order
                orderId:string
            )

            # Adds a product to the cart
            > extern addToCart(
                sku:string
                quantity:int
            )

            # Displays a product card to the user
            @disableAutoComplete
            > extern showProduct(sku:string)

            @bottom
            > system
            Current cart:
            {{toJson(cart)}}

            > assistant
            Hi {{userName}}, how can I help today?
        `);
    }

    return conversation;
}
```

`support-chat.ts`
```ts
const conversation=createSupportAgent(user,await sessions.getAsync(sessionId));

conversation.flatSubject.subscribe(flat=>{
    if(!flat){
        return;
    }
    renderMessages(flat.messages.filter(m=>(m.isUser || m.isAssistant) && m.renderTarget!=='hidden'));
    renderCart(flat.vars['cart']??[]);
});

export const sendMessageAsync=async (text:string)=>{
    await conversation.completeUserMessageAsync(text);
    await sessions.saveAsync(sessionId,conversation.convo);
}
```


## Checklist

1. **Persona** - a `@top` system message describing who the agent is and how it responds
2. **Context** - imports for policies, documents and reusable prompts
3. **State** - variables for data the agent and UI share
4. **Types** - structs and enums for function parameters and JSON responses
5. **Tools** - extern functions for every action the agent can take
6. **Current state** - `@edge` or `@bottom` messages showing state that changes
7. **Knowledge** - a RAG callback for large document sets
8. **UI** - bind to `flatSubject` for messages and variables
9. **Persistence** - save `conversation.convo` and pass options again when restoring
10. **Secrets** - keep credentials in extern function implementations


## Troubleshooting

### The model isn't calling a function

- Check that the function is declared in convo and implemented in `externFunctions`.
- Add `#` comments describing the function and its parameters.
- Check that the last message doesn't use `@call none`.
- Use `@call functionName` to require a call while testing.

### A system message shows stale values

Add `@edge` or `@bottom` so the message is evaluated after variables are updated.

### Function arguments are in the wrong position

Arguments are passed in declaration order and missing optional arguments are skipped. Declare
optional parameters last or accept a single struct parameter.

### `getCurrentConvoFunctionCallCtx` returns undefined

Call it before the first `await` in the function.

### An import fails with a not found error

- Check that an import service can import the path. `canImport` must return true and
  `handleImport` must return a module.
- If `importServices` is set, include `...convoImportService.all()` to keep the default services.
- If `importHandler` is set, it handles every import except `std://` imports.

### The RAG callback isn't called

- Check that RAG is enabled with `@rag`, `enableRag` or `__rag`.
- RAG only runs when the last message is a user message.

### `completeAsync` returns a status of `busy`

A completion is already running. Wait for it to finish or disable input while
`isCompletingSubject` is true.

### Inspecting what the model sees

`flattenAsync` returns the flattened conversation without completing it, and `toModelInputAsync`
returns the request sent to the model.

```ts
const flat=await conversation.flattenAsync();
console.log(flat.messages);

console.log(await conversation.toModelInputStringAsync());
```
