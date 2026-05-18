import {
    S3Client,
    CreateBucketCommand,
    PutObjectCommand,
} from "@aws-sdk/client-s3";

export default {
    name: "integracao-s3-hubspot",
    description: "",

    arguments: {

    },

    handle: async function () {
        try {
            if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
                throw new Error("Credenciais AWS não encontradas nas variáveis de ambiente.");
            }

            const hubspotToken = process.env.HUBSPOT_API_TOKEN;
            if (!hubspotToken) {
                throw new Error("HUBSPOT_API_TOKEN não encontrado nas variáveis de ambiente.");
            }

            const ra = 6324649;

            const region = process.env.AWS_REGION || "sa-east-1";

            const s3Client = new S3Client({
                region: region,
                credentials: {
                    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
                },
            });

            const bucketName = "unifaat-teste";
            try {
                const createBucketParams = {
                    Bucket: bucketName,
                };

                if (region !== "us-east-1") {
                    createBucketParams.CreateBucketConfiguration = {
                        LocationConstraint: region,
                    };
                }

                await s3Client.send(new CreateBucketCommand(createBucketParams));
                console.log(`Bucket "${bucketName}" criado com sucesso ou já existia.`);
            } catch (bucketError) {
                if (
                    bucketError.name === "BucketAlreadyOwnedByYou" ||
                    bucketError.name === "BucketAlreadyExists"
                ) {
                    console.log(`Bucket "${bucketName}" já existe.`);
                } else {
                    throw bucketError;
                }
            }

            const companies = [];
            let after;
            const limit = 100;
            const baseUrl = "https://api.hubapi.com/crm/v3/objects/companies";

            do {
                const query = new URLSearchParams({
                    limit: String(limit),
                    archived: "false",
                });

                if (after) {
                    query.set("after", after);
                }

                const url = `${baseUrl}?${query.toString()}`;
                const listResponse = await axios.get(url, {
                    headers: {
                        Authorization: `Bearer ${hubspotToken}`,
                    },
                });

                if (Array.isArray(listResponse.data.results)) {
                    companies.push(...listResponse.data.results);
                }

                after = listResponse.data.paging?.next?.after;
            } while (after);

            if (!companies.length) {
                console.log("Nenhuma company encontrada na API de listagem do HubSpot.");
                return;
            }

            for (const company of companies) {
                const companyId = company.id;
                if (!companyId) {
                    continue;
                }

                const companyResponse = await axios.get(`${baseUrl}/${companyId}`, {
                    headers: {
                        Authorization: `Bearer ${hubspotToken}`,
                    },
                });

                const companyJson = companyResponse.data;
                const objectKey = `${ra}/${companyId}.json`;

                await s3Client.send(
                    new PutObjectCommand({
                        Bucket: bucketName,
                        Key: objectKey,
                        Body: JSON.stringify(companyJson, null, 2),
                        ContentType: "application/json",
                    })
                );

                console.log(`Salvo company ${companyId} em s3://${bucketName}/${objectKey}`);
            }
        } catch (error) {
            console.error("Erro ao criar bucket ou inserir arquivo:", error);
        }
    },
};