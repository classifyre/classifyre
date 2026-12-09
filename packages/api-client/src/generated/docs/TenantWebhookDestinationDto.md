
# TenantWebhookDestinationDto


## Properties

Name | Type
------------ | -------------
`kind` | [TenantWebhookKind](TenantWebhookKind.md)
`provider` | [TenantWebhookProvider](TenantWebhookProvider.md)
`signed` | boolean
`fields` | [Array&lt;TenantWebhookDestinationFieldDto&gt;](TenantWebhookDestinationFieldDto.md)

## Example

```typescript
import type { TenantWebhookDestinationDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "provider": null,
  "signed": null,
  "fields": null,
} satisfies TenantWebhookDestinationDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookDestinationDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


