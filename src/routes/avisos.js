export default async function avisosRoute(fastify){
    fastify.addContentTyeParser(
        "application/json",
        {parseAs : "buffer"},
        (request, body, done) => done(null, body)
    )
    
    fastify.post("/avisos",{bodyLimit: 256*1024}, async (req, rep) =>{
        const json = req.body

        if(!json || json.length === 0 ){
            return rep.code(400).send({errp: "corpo vazio"})
        }
        let avisos
        try{
            aviso = JSON.parse(json.toString("utf8"))
        }catch{
            return rep.code(400).send({erro: "json invalido"})
        }

        return rep.code(202).send()
    })
}