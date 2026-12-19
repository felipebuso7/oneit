import {beforeEach, describe, expect, it, vi} from "vitest";
import sharp from "sharp";
import {submitManualCompletion} from "@/app/(portal)/portal/tickets/[id]/manual-completion/actions";

const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/auth/current-user",()=>({requireUser:async()=>({supabase:{rpc}})}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));

async function form(blank=false) {
  const data=new FormData();
  const image=await sharp({create:{width:100,height:50,channels:3,background:blank?"white":"black"}}).png().toBuffer();
  for(const [key,value] of Object.entries({
    ticketId:crypto.randomUUID(),orderId:crypto.randomUUID(),version:"1",finishedAt:"2026-12-01T12:20",
    result:"Resolvido",execution:"Serviço executado",reason:"Registro manual",returnRequired:"no",
    cause:"",solution:"",pending:"",notes:"",finalStatus:"TECHNICALLY_COMPLETED",confirmed:"yes",
    materials:"[]",evidence:"[]",signerRole:"CUSTOMER",signerName:"Cliente",
    signatureDataUrl:"data:image/png;base64,"+image.toString("base64")
  })) data.set(key,value);
  return data;
}
describe("conclusão manual",()=>{
  beforeEach(()=>{rpc.mockReset();});
  it("recusa assinatura em branco antes de gravar",async()=>{
    expect((await submitManualCompletion(await form(true))).error).toContain("em branco");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("exige justificativa do técnico e só redireciona após recibo",async()=>{
    const data=await form();
    data.set("signerRole","TECHNICIAN");
    expect((await submitManualCompletion(data)).error).toContain("justifique");
    expect(rpc).not.toHaveBeenCalled();
    data.set("noCustomerReason","Solicitante ausente");
    rpc.mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({data:crypto.randomUUID(),error:null});
    const spy=vi.spyOn(console,"error").mockImplementation(()=>{});
    try {
      expect((await submitManualCompletion(data)).redirectTo).toBeUndefined();
      expect((await submitManualCompletion(data)).redirectTo).toContain(String(data.get("ticketId")));
      expect(rpc).toHaveBeenCalledWith("submit_manual_field_completion",expect.objectContaining({
        target_details:expect.objectContaining({signerRole:"TECHNICIAN",noCustomerReason:"Solicitante ausente"})
      }));
    } finally {spy.mockRestore();}
  });
});
