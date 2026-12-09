
# TenantMcpTokenCreatedDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`owner` | string
`ownerName` | string
`mine` | boolean
`tokenPreview` | string
`isActive` | boolean
`workspaceIds` | Array&lt;string&gt;
`lastUsedAt` | Date
`revokedAt` | Date
`createdAt` | Date
`updatedAt` | Date
`plainTextToken` | string

## Example

```typescript
import type { TenantMcpTokenCreatedDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": 6c0ae0a4-2740-4c37-aa29-c9c69522e053,
  "name": Claude Desktop on my laptop,
  "owner": user:9a1d…,
  "ownerName": Dana Example,
  "mine": null,
  "tokenPreview": cfmcp_6c0ae0a4...a1b2c,
  "isActive": null,
  "workspaceIds": null,
  "lastUsedAt": null,
  "revokedAt": null,
  "createdAt": null,
  "updatedAt": null,
  "plainTextToken": cfmcp_6c0ae0a4-2740-4c37-aa29-c9c69522e053.<secret>,
} satisfies TenantMcpTokenCreatedDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantMcpTokenCreatedDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


