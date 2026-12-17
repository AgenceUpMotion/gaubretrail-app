import {ImageResponse} from 'next/og';
import React from 'react';
export async function GET(request,{params}){
 const {size}=await params,n=Number(size);
 if(![192,512].includes(n))return new Response(null,{status:404});
 return new ImageResponse(React.createElement('div',{style:{display:'flex',width:'100%',height:'100%',alignItems:'center',justifyContent:'center',background:'#FCFE47'}},
   React.createElement('div',{style:{display:'flex',alignItems:'center',justifyContent:'center',width:'65%',height:'65%',background:'#FA65A5',border:'8px solid #151515',borderRadius:'32%',fontSize:n*.48,fontWeight:800,color:'#151515'}},'k.')),{width:n,height:n});
}
