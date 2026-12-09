
# WorkspaceMcpConnectionsDto


## Properties

Name | Type
------------ | -------------
`mcpEnabled` | boolean
`showsEveryone` | boolean
`totalTools` | number
`connections` | [Array&lt;WorkspaceMcpConnectionDto&gt;](WorkspaceMcpConnectionDto.md)

## Example

```typescript
import type { WorkspaceMcpConnectionsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "mcpEnabled": null,
  "showsEveryone": null,
  "totalTools": 185,
  "connections": null,
} satisfies WorkspaceMcpConnectionsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkspaceMcpConnectionsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


