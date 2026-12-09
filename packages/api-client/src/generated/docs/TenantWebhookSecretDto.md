
# TenantWebhookSecretDto


## Properties

Name | Type
------------ | -------------
`secret` | string
`previousSecret` | string
`previousSecretExpiresAt` | Date

## Example

```typescript
import type { TenantWebhookSecretDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "secret": whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw,
  "previousSecret": null,
  "previousSecretExpiresAt": null,
} satisfies TenantWebhookSecretDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookSecretDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


