import { ConvoModelInfo } from "../convo-types.js";

const m=(num:number)=>num/1000000;
let chatModel:ConvoModelInfo;

const claudeModel=(name:string,alias:string,inputPrice:number,outputPrice:number):ConvoModelInfo=>({
    name,
    aliases:[{name:alias}],
    supportsFunctionCalling:true,
    supportsChat:true,
    contextWindowSize:200000,
    inputCapabilities:['text','image'],
    outputCapabilities:['text'],
    inputTokenPriceUsd:m(inputPrice),
    outputTokenPriceUsd:m(outputPrice),
});

export const knownConvoAnthropicModels:ConvoModelInfo[]=[
    claudeModel('claude-opus-4-5-20251101','claude-opus-4-5',5,25),
    chatModel=claudeModel('claude-sonnet-4-5-20250929','claude-sonnet-4-5',3,15),
    claudeModel('claude-haiku-4-5-20251001','claude-haiku-4-5',1,5),
    claudeModel('claude-opus-4-1-20250805','claude-opus-4-1',15,75),
    claudeModel('claude-opus-4-20250514','claude-opus-4-0',15,75),
    claudeModel('claude-sonnet-4-20250514','claude-sonnet-4-0',3,15),
    claudeModel('claude-3-7-sonnet-20250219','claude-3-7-sonnet-latest',3,15),
    claudeModel('claude-3-5-haiku-20241022','claude-3-5-haiku-latest',0.8,4),
]

for(const m of knownConvoAnthropicModels){
    Object.freeze(m);
}

export const defaultAnthropicChatModel=chatModel;

const nonThinkingModelPrefixes=['claude-3-5','claude-3-haiku','claude-3-opus','claude-3-sonnet'];

/**
 * Returns true if the model supports extended thinking
 */
export const anthropicModelSupportsThinking=(model:string):boolean=>{
    return !nonThinkingModelPrefixes.some(p=>model.startsWith(p));
}
