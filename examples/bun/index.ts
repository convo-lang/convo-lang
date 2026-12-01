import { Conversation, getCurrentConvoFunctionCallCtx, initConvo } from "@convo-lang/convo-lang";
import { uuid } from "@iyio/common";

initConvo();

const hi=async ()=>{
    const c=new Conversation();
    c.append('> user\nhi');
    const r=await c.completeAsync();
    console.log(r.message?.content);
}
//await hi();

const appendCallAsync=async ()=>{

    const c=new Conversation();
    c.append(/*convo*/`

        > addNum(a:number b:number) -> (
            add(a b)
        )

        > user
        hi
    `);

    const result=await c.callFunctionAsync('addNum',{a:4,b:5});

    console.log('=== Convo ===',c.convo,'\n\n=== RESULT ===\n',result);
}
//await appendCallAsync();

const setStateInExtern=async ()=>{

    const c=new Conversation({
        externFunctions:{
            setAge:(userName:string,age:number)=>{
                const fx=getCurrentConvoFunctionCallCtx();
                fx?.ctx.setVar(`users.${uuid()}.${userName}.age`,age);
                return `${userName} age set to ${age}`
            }
        }
    });

    c.append(/*convo*/`
        > define
        users={}
        users.matt.hobby='base ball'
        users.tim.cars.1.name='Mustang'
        animals.0={name:'cat'}
        book.page_1={title:'cool'}

        adminName='mat'
        setVar('admins.{{adminName}}.nickname','Lil Mat')

        > extern setAge(userName:string age:number)

        > user
        Set Joe's age to 33

        {Joe:{}}
    `);


    const r=await c.completeAsync({returnOnCalled:true});

    console.log('=== Convo ===',c.convo,'\n\n=== RESULT ===\n',r.message?.content??r.lastFnCall?.returnValue,JSON.stringify(r.flat?.vars,null,4));
}
//await setStateInExtern();

const doDefine=async ()=>{
    const c=new Conversation();
    c.append(/*convo*/`

        @callResult
        > do
        x=1

        > nop
    `);

    const flat=await c.flattenAsync();
    console.log('hio 👋 👋 👋 flat messages',flat.messages);
}
await doDefine();