import { Scope, ScopeRegistration, secretManager } from "@iyio/common";
import { convoCompletionService, convoConversationConverterProvider } from "../convo.deps.js";
import { defaultAnthropicChatModel, knownConvoAnthropicModels } from "./anthropic-models.js";
import { anthropicApiKeyParam, anthropicBaseUrlParam, anthropicChatModelParam, anthropicSecretsParam, anthropicVisionModelParam } from "./anthropic-params.js";
import { AnthropicConvoCompletionService } from "./AnthropicConvoCompletionService.js";
import { AnthropicConvoConverter } from "./AnthropicConvoConverter.js";

export const convoAnthropicModule=(scope:ScopeRegistration)=>{
    scope.implementService(convoCompletionService,createAnthropicConvoServiceFromScope);
    scope.addProvider(convoConversationConverterProvider,createAnthropicConvoConverterFromScope);
}

export const createAnthropicConvoServiceFromScope=(scope:Scope):AnthropicConvoCompletionService=>{
    return new AnthropicConvoCompletionService({
        apiKey:scope.to(anthropicApiKeyParam).get(),
        apiBaseUrl:scope.to(anthropicBaseUrlParam).get(),
        secretManager:scope.to(secretManager).get(),
        secretsName:scope.to(anthropicSecretsParam).get(),
        models:knownConvoAnthropicModels,
    });
}

export const createAnthropicConvoConverterFromScope=(scope:Scope):AnthropicConvoConverter=>{
    return new AnthropicConvoConverter({
        chatModel:scope.to(anthropicChatModelParam).get()??defaultAnthropicChatModel.name,
        visionModel:scope.to(anthropicVisionModelParam).get(),
        models:knownConvoAnthropicModels,
    });
}
