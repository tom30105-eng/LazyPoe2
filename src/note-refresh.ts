/** A single in-flight refresh. Disposal prevents late data and timer resurrection. */
export function noteRefresh<T>(read:()=>Promise<T>, apply:(value:T|undefined)=>void, delay=100) {
  let disposed=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  async function refresh(){
    try {const value=await read();if(!disposed)apply(value);}
    catch {if(!disposed)apply(undefined);}
    finally {if(!disposed)timer=setTimeout(refresh,delay);}
  }
  void refresh();
  return ()=>{disposed=true;clearTimeout(timer);};
}
