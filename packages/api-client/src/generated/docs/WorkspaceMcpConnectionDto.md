
# WorkspaceMcpConnectionDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`owner` | string
`ownerName` | string
`mine` | boolean
`isActive` | boolean
`allWorkspaces` | boolean
`roles` | [Array&lt;McpConnectionRoleDto&gt;](McpConnectionRoleDto.md)
`readTools` | number
`changeTools` | number
`lastUsedAt` | Date
`createdAt` | Date

## Example

```typescript
import type { WorkspaceMcpConnectionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": 6c0ae0a4-2740-4c37-aa29-c9c69522e053,
  "name": Claude Desktop on my laptop,
  "owner": user:9a1d…,
  "ownerName": Dana Example,
  "mine": null,
  "isActive": null,
  "allWorkspaces": null,
  "roles": null,
  "readTools": 61,
  "changeTools": 0,
  "lastUsedAt": null,
  "createdAt": null,
} satisfies WorkspaceMcpConnectionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkspaceMcpConnectionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


